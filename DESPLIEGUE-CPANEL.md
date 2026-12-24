# Despliegue en cPanel (Application Manager + PostgreSQL)

El integrador corre como aplicación Node.js bajo Phusion Passenger y guarda todo en PostgreSQL.
Tiene login propio (usuario y contraseña) porque, a diferencia de la versión de Windows, aquí queda
accesible desde internet.

## 0. Antes de empezar (importante)

**El servidor debe poder llegar al agente REST de ContaPyme.** En la versión de Windows ambos estaban
en el mismo equipo; ahora ContaPyme está en tu oficina o en otro servidor. Opciones, de mejor a peor:

1. **VPN** (WireGuard, Tailscale…) entre el servidor y el equipo de ContaPyme; en Configuración usas la IP privada.
2. **Túnel** (por ejemplo Cloudflare Tunnel) que publique el puerto del agente solo para tu servidor.
3. **Abrir el puerto en el router** con regla de firewall que acepte únicamente la IP del servidor.
   El agente habla HTTP sin cifrar: evita exponerlo abiertamente a internet.

Si tu proveedor de hosting bloquea conexiones salientes a puertos no estándar, también habrá que pedirle que lo permita.

Requisitos del servidor: cPanel con **Application Manager** habilitado, Node.js **22 o superior**
(paquete `ea-nodejs22` o `ea-nodejs24` en EasyApache; si solo hay versiones anteriores, pídeselo al proveedor),
PostgreSQL y un dominio o subdominio con **SSL (AutoSSL)** activo. No uses el sitio sin HTTPS: la contraseña viajaría sin cifrar.

## 1. Crear la base de datos (cPanel → PostgreSQL® Databases)

1. **Create a New Database**: por ejemplo `integrador` (cPanel le antepone tu usuario: `miusuario_integrador`).
2. **PostgreSQL Users → Add New User**: por ejemplo `integrador` con una contraseña larga.
3. **Add a User To a Database**: elige el usuario y la base, y marca **ALL PRIVILEGES**.
4. Arma la cadena de conexión (si la contraseña tiene símbolos como `@ : / # ?`, codifícalos, p. ej. `@` → `%40`):

   ```
   postgresql://miusuario_integrador:LA_CLAVE@localhost:5432/miusuario_integrador
   ```

Las tablas se crean solas la primera vez que arranca la aplicación.

## 2. Subir el código

1. Sube la carpeta del proyecto **fuera de `public_html`**, por ejemplo a `/home/miusuario/integrador`
   (Git Version Control, File Manager o SFTP). No subas `node_modules` ni `.env`.
2. La carpeta debe contener `app.js`, `package.json` y `package-lock.json` en su raíz.

## 3. Registrar la aplicación (cPanel → Software → Application Manager)

1. **Register Application** y completa:
   - **Application Name**: `Integrador Faktur`
   - **Deployment Domain**: el dominio o subdominio (recomendado un subdominio, p. ej. `integrador.tudominio.com`)
   - **Base Application URL**: `/`
   - **Application Path**: `integrador` (la carpeta del paso 2)
   - **Deployment Environment**: `Production`
2. En **Environment Variables → Add Variable** crea estas (ver `.env.example`):

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | la cadena del paso 1 |
   | `APP_USUARIO` | el usuario con el que entrarás |
   | `APP_CLAVE` | una contraseña larga (mínimo 10 caracteres) |
   | `APP_SECRETO` | una cadena aleatoria de 64 caracteres (genérala con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` o con cualquier generador) |
   | `NODE_ENV` | `production` |

3. Guarda y pulsa **Ensure Dependencies** (instala los paquetes de `package.json`). Si la cuenta tiene acceso SSH,
   también sirve `npm ci --omit=dev` dentro de la carpeta, usando el Node de EasyApache:
   `export PATH=/opt/cpanel/ea-nodejs22/bin:$PATH`.
4. Pulsa **Reload/Restart** en la aplicación (o crea el archivo `integrador/tmp/restart.txt`).

## 4. Primer ingreso y configuración

1. Abre `https://integrador.tudominio.com`. Te lleva a la pantalla de ingreso: usa `APP_USUARIO` y `APP_CLAVE`.
2. Aparece el asistente de configuración: IP y puerto del agente de ContaPyme (alcanzables desde el servidor, ver sección 0),
   email, contraseña, `iapp`, NIT, URL y token de Faktur. **Probar conexión** y, si pasa, **Guardar**.

## Operación diaria

- **Actualizar el código**: sube los archivos nuevos, pulsa **Ensure Dependencies** si cambió `package.json` y reinicia la aplicación.
- **Copia de seguridad**: la información (configuración e historial) está en PostgreSQL. Usa
  cPanel → *Backup* o `pg_dump` de la base `miusuario_integrador`.
- **Logs**: `integrador/logs/` (rotan a diario y se conservan 14 días) y los de Passenger que muestra Application Manager.
- **Cambiar la contraseña de acceso**: edita `APP_CLAVE` en Environment Variables y reinicia la aplicación.
- Los envíos corren en segundo plano dentro del proceso. Si Passenger reinicia la aplicación en medio de un envío,
  el avance en pantalla se pierde, pero lo ya enviado queda en el historial: vuelve a consultar y reenvía lo pendiente
  (las ya enviadas aparecen marcadas).

## Si algo falla

| Síntoma | Qué revisar |
|---|---|
| Error 500 / la app no arranca | Los logs de Passenger en Application Manager. Causa típica: falta `APP_CLAVE` (la app se niega a arrancar sin ella), `DATABASE_URL` mal escrita o dependencias sin instalar. |
| `permission denied for schema public` | Con PostgreSQL 15 o superior, el usuario necesita permiso de creación. Como administrador (phpPgAdmin o `psql`): `GRANT ALL ON SCHEMA public TO miusuario_integrador;` |
| `password authentication failed` | Usuario o clave de `DATABASE_URL` incorrectos, o símbolos de la clave sin codificar. |
| «No se pudo conectar con ContaPyme» | El servidor no alcanza la IP y puerto del agente (sección 0). Pruébalo desde **Estado de la conexión**. |
| Te saca a la pantalla de ingreso a cada rato | Define `APP_SECRETO` (sin él, las sesiones se pierden en cada reinicio de Passenger). |
| `Cannot find module` | Faltan dependencias: **Ensure Dependencies** y reiniciar. |
