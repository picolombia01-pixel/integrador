// index.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import logsRouter from "./logs.routes.mjs";
import facturaLogsRouter from "./facturaLogs.routes.mjs";
import configRouter from "./config.routes.mjs";
import { enviosRouter, facturasRouter } from "./envios.routes.mjs";
import estadoRouter from "./estado.routes.mjs";
import logger from "./logger.mjs";
import { authRouter, exigirSesion, validarAuth } from "./auth.mjs";
import { iniciarEsquema } from "./datos.mjs";

const app = express();
const raiz = path.dirname(fileURLToPath(import.meta.url));

// Detrás del proxy de cPanel (Apache/Passenger): necesario para req.ip y cookies Secure.
app.set("trust proxy", 1);
app.disable("x-powered-by");

// Middlewares básicos
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true })); // Por si usas x-www-form-urlencoded

// Todo exige sesión salvo /health, la pantalla de ingreso y /auth/*.
app.use(exigirSesion);
app.use("/auth", authRouter);

// Interfaz: estáticos propios y Bootstrap servido localmente (sin CDN)
app.use(express.static(path.join(raiz, "public")));
app.use("/vendor/bootstrap", express.static(path.join(raiz, "node_modules", "bootstrap", "dist")));

app.use("/api/config", configRouter);
app.use("/api/facturas", facturasRouter);
app.use("/api/envios", enviosRouter);
app.use("/api/estado", estadoRouter);

// Salud
app.get("/health", async (_req, res) => {
  res.json({ ok: true, ts: new Date().toISOString() });

});


// Historial de envíos (bitácora en PostgreSQL)
app.use("/logs/facturas", facturaLogsRouter);

// Montar las rutas de logs protegidas
//app.use("/logs", logsRouter);

// Errores siempre como { ok: false, mensaje } en lenguaje del usuario (subtarea 4.7).
app.use(["/api", "/logs"], (_req, res) => {
  res.status(404).json({ ok: false, mensaje: "Esa acción no existe en el integrador." });
});
app.use((err, _req, res, _next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ ok: false, mensaje: "Los datos enviados no son válidos." });
  }
  logger.error("Error inesperado", { mensaje: err.message, stack: err.stack });
  res.status(err.status && err.status < 500 ? err.status : 500).json({
    ok: false,
    mensaje: "Ocurrió un error inesperado. Revisa los logs del integrador.",
  });
});




// Arranque. Bajo Passenger (cPanel → Application Manager) el puerto lo asigna Passenger y `listen` se
// redirige a su socket; en local escucha en 127.0.0.1:PORT.
validarAuth();
await iniciarEsquema();

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || "127.0.0.1";
app.listen(PORT, HOST, () => {
  logger.info(`Integrador escuchando (puerto ${PORT})`);
}).on("error", (err) => {
  logger.error("No se pudo abrir el puerto", { mensaje: err.message });
  process.exit(1);
});
