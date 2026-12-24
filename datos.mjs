// datos.mjs — la única base PostgreSQL del integrador (configuración y bitácora de envíos).
// Conexión: DATABASE_URL (postgresql://usuario:clave@host:5432/base) o las variables estándar PG*.
import pg from "pg";

// `bigint` (COUNT, etc.) llega como número: aquí nunca pasa de 2^53.
pg.types.setTypeParser(20, (v) => Number(v));

export const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL || undefined,
    max: Number(process.env.PG_POOL_MAX || 5),
    ssl: process.env.PGSSL === "1" ? { rejectUnauthorized: process.env.PGSSL_NO_VERIFICAR !== "1" } : undefined,
});
pool.on("error", (err) => console.error("Error en una conexión inactiva de PostgreSQL:", err.message));

/** Ejecuta una consulta parametrizada ($1, $2…). Devuelve las filas. */
export async function consultar(sql, params = []) {
    const { rows } = await pool.query(sql, params);
    return rows;
}

/** Crea las tablas si no existen. Se llama una vez al arrancar. */
export async function iniciarEsquema() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS configuracion (
            id             INTEGER PRIMARY KEY CHECK (id = 1),
            ip             TEXT NOT NULL,
            puerto         INTEGER NOT NULL,
            email          TEXT NOT NULL,
            contrasena_md5 TEXT NOT NULL,
            iapp           TEXT NOT NULL,
            nit            TEXT NOT NULL,
            faktur_url     TEXT NOT NULL,
            faktur_token   TEXT NOT NULL,
            actualizado    TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS factura_envios_log (
            id             SERIAL PRIMARY KEY,
            operation_id   TEXT NOT NULL,
            success        INTEGER NOT NULL,      -- 1 = OK, 0 = ERROR
            http_status    INTEGER,
            intento        INTEGER,
            request_body   TEXT,                  -- JSON stringify
            response_body  TEXT,                  -- JSON stringify
            error_message  TEXT,
            created_at     TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_factura_envios_log_operation_id ON factura_envios_log(operation_id);
        CREATE INDEX IF NOT EXISTS idx_factura_envios_log_success ON factura_envios_log(success);
        CREATE INDEX IF NOT EXISTS idx_factura_envios_log_created_at ON factura_envios_log(created_at);
    `);
}

export async function cerrarBase() {
    await pool.end();
}
