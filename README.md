# Integrador de facturas ContaPyme → Faktur

Aplicación web que lee las facturas de venta del ERP **ContaPyme**, las convierte al formato de
**Faktur** y se las envía. Esta versión está pensada para un **servidor con cPanel** (Application Manager
de Node.js + PostgreSQL), con acceso protegido por usuario y contraseña. Se configura desde su propia
pantalla y se usa desde el navegador cuando el usuario lo decide.

**Instalación en el servidor: [DESPLIEGUE-CPANEL.md](DESPLIEGUE-CPANEL.md).**

![Pantalla "Enviar facturas" después de un envío](docs/img/enviar.png)

## Qué hace

- **Configuración desde el navegador.** IP y puerto de ContaPyme, usuario, `iapp`, NIT y token de Faktur
  se escriben una vez y se guardan en PostgreSQL. Solo se pueden guardar si la prueba de conexión pasa.
- **Consulta de facturas** por día, por rango de fechas o por números de factura, con las ya enviadas
  marcadas.
- **Envío a demanda.** El usuario elige las facturas y el envío corre en segundo plano con barra de
  progreso. Una factura con problemas falla sola, con su motivo, y las demás siguen.
- **Reintento** de las fallidas con un botón.
- **Historial** de todos los envíos, con lo que se mandó y lo que respondió Faktur.
- **Estado de la conexión**, con una prueba para ContaPyme y otra para Faktur.

## Cómo funciona

```
Navegador ──HTTPS + login──► Integrador (Node.js + Express bajo Passenger/cPanel)
                                 ├──► Agente ContaPyme  http://<ip>:<puerto>/datasnap/rest/   (solo lectura)
                                 ├──► PostgreSQL: configuración + bitácora de envíos
                                 └──► HTTPS ──► Faktur  /api/operations/
```

1. **Consultar**: el integrador inicia sesión en el agente REST de ContaPyme y pide la lista de
   facturas (`GetListaOperaciones`), página por página.
2. **Enviar**: por cada factura elegida pide el detalle (`DoExecuteOprAction`) y los datos del comprador
   (`GetInfoTercero`), arma el payload de Faktur y lo envía (`POST /api/operations/`). Ante fallos de red
   o de servidor reintenta hasta 3 veces.
3. **Registrar**: cada resultado queda en la bitácora con el número real de intentos y la hora de
   Bogotá. Esa bitácora es la que marca las facturas como "Ya enviada".

**ContaPyme es de solo lectura**: el integrador consulta y nunca modifica el ERP.

## Requisitos

- Servidor con cPanel: Application Manager (Node.js 22 o superior) y PostgreSQL.
- Dominio o subdominio con HTTPS.
- Que el servidor alcance el agente REST de ContaPyme (VPN, túnel o puerto restringido por IP) y tenga salida HTTPS hacia Faktur.

## Instalación

Paso a paso en [DESPLIEGUE-CPANEL.md](DESPLIEGUE-CPANEL.md). Resumen: crear la base y el usuario en
PostgreSQL, subir el código, registrar la aplicación en Application Manager (archivo de arranque `app.js`),
definir las variables de entorno y pulsar *Ensure Dependencies*.

En desarrollo local: `cp .env.example .env`, ajusta `DATABASE_URL` y `npm run manual`
(con `AUTH_DESACTIVADA=1` si no quieres login en tu equipo).

Variables de entorno:

| Variable | Para qué | Por defecto |
|---|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL (`postgresql://usuario:clave@host:5432/base`) | — (obligatoria) |
| `APP_USUARIO` | Usuario de acceso | `admin` |
| `APP_CLAVE` | Contraseña de acceso (mínimo 10 caracteres) | — (obligatoria) |
| `APP_SECRETO` | Clave para firmar las sesiones; sin ella se cierran al reiniciar | aleatoria por arranque |
| `SESION_HORAS` | Duración de la sesión | `12` |
| `COOKIE_SECURE` | `1` fuerza la cookie `Secure` si el proxy no informa HTTPS | detecta HTTPS |
| `PORT` / `HOST` | Puerto y dirección (Passenger los reemplaza) | `4000` / `127.0.0.1` |
| `LOGS_DIR` | Carpeta de los logs | `./logs` |
| `PGSSL` | `1` si PostgreSQL exige SSL | desactivado |
| `CONTAPYME_PUERTO_LOCAL` | Si se define, busca el agente en `127.0.0.1` a ese puerto (solo si el agente está en el mismo servidor) | no busca |
| `AUTH_DESACTIVADA` | `1` desactiva el login (solo desarrollo y pruebas) | `0` |

## Uso

### Primera configuración

La primera vez, toda la app lleva a este asistente. Si encuentra el agente de ContaPyme en el mismo
equipo, rellena la IP y el puerto. **Probar conexión** inicia sesión de verdad y hace una consulta de
prueba; **Guardar** solo se habilita si esa prueba pasa.

![Asistente de configuración inicial](docs/img/configuracion.png)

Después se puede cambiar desde **Configuración**: la contraseña y el token aparecen ocultos, y si se
dejan vacíos se conservan los guardados. El mismo programa sirve para pruebas y producción: solo cambian
la URL y el token de Faktur.

### Enviar facturas

1. Elige **Un día**, **Rango de fechas** o **Números de factura** y pulsa **Consultar**. Una entrada
   inválida se marca antes de consultar.
2. En la lista, las **ya enviadas** aparecen marcadas y desmarcadas por defecto. Elige las que quieras y
   pulsa **Enviar a Faktur**. Si eliges alguna ya enviada, pide confirmación.
3. Sigue el progreso ("5 de 8"). Al terminar verás cuántas llegaron bien y la tabla de fallidas con su
   motivo.
4. Pulsa **Reintentar las fallidas** para reenviar solo esas.

Mientras hay un envío en curso no se puede consultar ni enviar otra vez, y el servidor rechaza mandar la
misma factura dos veces a la vez.

### Historial

Todos los envíos, filtrables por número de factura y por resultado. **Ver** abre lo que se envió a
Faktur y lo que respondió.

![Historial de envíos](docs/img/historial.png)

![Detalle de un envío fallido](docs/img/detalle.png)

### Estado de la conexión

Muestra a qué ContaPyme y a qué Faktur apunta la configuración, con un botón de prueba para cada uno.
La prueba de Faktur no crea ni lista operaciones: solo comprueba la URL y el token.

![Estado de la conexión](docs/img/estado.png)

## Datos y copia de seguridad

Toda la información (configuración y bitácora de envíos) vive en PostgreSQL, en dos tablas que la app
crea sola: `configuracion` y `factura_envios_log`. La copia de seguridad es la de la base (cPanel → Backup
o `pg_dump`). Los logs técnicos van a `logs/` y rotan cada día.

## Seguridad

- **Todo exige iniciar sesión** (usuario y contraseña de `APP_USUARIO` / `APP_CLAVE`), salvo `/health` y la
  pantalla de ingreso. La sesión es una cookie `HttpOnly`, `SameSite=Strict` y firmada; tras 5 intentos
  fallidos desde una misma IP se bloquea el ingreso 15 minutos. La app no arranca si falta `APP_CLAVE`.
- Usa siempre HTTPS (AutoSSL de cPanel).
- No hay credenciales en el código: la clave de ContaPyme (en MD5, que es lo que pide el agente) y el token
  de Faktur viven en PostgreSQL y se escriben desde la pantalla de configuración.
- El filtro que se envía a ContaPyme se construye solo con valores validados (fechas `AAAA-MM-DD` y
  números con letras, dígitos y guiones), nunca con texto libre.
- Los errores se muestran en lenguaje del usuario, sin detalles técnicos.

## Pruebas

```bash
export TEST_PG_ADMIN_URL=postgresql://postgres:clave@127.0.0.1:5432/postgres   # un PostgreSQL con permiso CREATE DATABASE
npm test
```

Cada prueba crea su propia base temporal y la borra al terminar.

Las pruebas no necesitan red: ContaPyme y Faktur se simulan en local (`test/simuladores/`) y el
integrador se arranca como proceso real. Cada prueba lleva el id de la subtarea que comprueba. Una
"puerta" en `package.json` (`config.etapa`) marca hasta qué etapa son obligatorias; las de etapas
posteriores se ejecutan pero se informan como TODO.

El **CI** (GitHub Actions, `.github/workflows/pruebas.yml`) ejecuta `npm test` en Linux (con PostgreSQL) con Node 22
y 24 en cada push y en cada pull request. Un cambio entra a `main` solo por PR con el CI en verde.

El contrato HTTP que fijan las pruebas está en [`test/README.md`](test/README.md).

## Estructura

| Archivo / carpeta | Qué contiene |
|---|---|
| `app.js` | Archivo de arranque para Passenger: carga el servidor ESM |
| `importador_facturas_manual.mjs` | Servidor Express: sirve la interfaz y monta las rutas |
| `auth.mjs` | Login, sesiones firmadas y protección de todas las rutas |
| `api.mjs` | Cliente de ContaPyme, transformación al formato de Faktur y envío con reintentos |
| `filtro.mjs` | Construye el filtro de la consulta a partir de valores validados |
| `envios.mjs`, `envios.routes.mjs` | Consulta (`/api/facturas`) y envíos en segundo plano (`/api/envios`) |
| `configuracion.mjs`, `config.routes.mjs` | Configuración en PostgreSQL (`/api/config`) |
| `estado.routes.mjs` | Estado y pruebas de conexión (`/api/estado`) |
| `facturaLogs.*.mjs` | Bitácora de envíos e historial (`/logs/facturas`) |
| `datos.mjs`, `logger.mjs` | Conexión y esquema de PostgreSQL, y logs con rotación diaria |
| `public/` | Interfaz (HTML, JS y Bootstrap servido en local) |
| `test/` | Pruebas por etapa, simuladores y ayudas |
| `fixtures/` | Respuestas reales de ContaPyme y Faktur, anonimizadas, para los simuladores |
| `scripts/exploracion/` | Herramientas para capturar respuestas reales (leen `.env`; no las usa la app) |
