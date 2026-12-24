// Archivo de arranque para cPanel → Application Manager (Phusion Passenger).
// Passenger busca "app.js" y lo carga con require(); el integrador es ESM, así que se importa dinámicamente.
import("./importador_facturas_manual.mjs").catch((err) => {
  console.error("No se pudo arrancar el integrador:", err);
  process.exit(1);
});
