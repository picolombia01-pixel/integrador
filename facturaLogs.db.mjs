// facturaLogs.db.mjs — bitácora de envíos a Faktur en PostgreSQL (tabla factura_envios_log).
import moment from "moment-timezone";
import { consultar } from "./datos.mjs";

export async function guardarLogFactura({
    operationId,
    success,
    httpStatus,
    intento = 1,
    requestBody,
    responseBody,
    errorMessage,
}) {
    await consultar(
        `INSERT INTO factura_envios_log
            (operation_id, success, http_status, intento, request_body, response_body, error_message, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
            operationId ?? "",
            success ? 1 : 0,
            httpStatus ?? null,
            intento,
            requestBody ? JSON.stringify(requestBody) : null,
            responseBody ? JSON.stringify(responseBody) : null,
            errorMessage ?? null,
            moment().tz("America/Bogota").format(), // ISO 8601 con -05:00
        ],
    );
}

/** De los `operationIds` dados, los que tienen un envío correcto en la bitácora. */
export async function yaEnviadas(operationIds) {
    if (!operationIds.length) return new Set();
    const filas = await consultar(
        `SELECT DISTINCT operation_id FROM factura_envios_log
         WHERE success = 1 AND operation_id = ANY($1::text[])`,
        [operationIds.map(String)],
    );
    return new Set(filas.map((f) => f.operation_id));
}

// Para consultas desde las rutas
export async function listarLogs({
    operationId,
    success, // 0 o 1 (opcional)
    page = 1,
    pageSize = 50,
} = {}) {
    const where = [];
    const params = [];

    if (operationId) {
        params.push(operationId);
        where.push(`operation_id = $${params.length}`);
    }
    if (success === 0 || success === 1) {
        params.push(success);
        where.push(`success = $${params.length}`);
    }

    const filtro = where.length ? "WHERE " + where.join(" AND ") : "";
    const offset = (page - 1) * pageSize;

    const data = await consultar(
        `SELECT * FROM factura_envios_log ${filtro} ORDER BY id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset],
    );
    const [{ total }] = await consultar(`SELECT COUNT(*) AS total FROM factura_envios_log ${filtro}`, params);
    return { data, total };
}

export async function obtenerLogPorId(id) {
    const [fila] = await consultar(`SELECT * FROM factura_envios_log WHERE id = $1`, [id]);
    return fila;
}
