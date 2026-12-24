// auth.mjs — acceso con usuario y contraseña (un solo usuario, definido en variables de entorno).
// En el servidor la app es accesible desde internet, así que TODO (menos /health y la pantalla de
// ingreso) exige una sesión válida. La sesión es una cookie firmada con HMAC-SHA256.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import express from "express";
import logger from "./logger.mjs";

const DESACTIVADA = process.env.AUTH_DESACTIVADA === "1"; // solo para desarrollo y pruebas locales
const USUARIO = process.env.APP_USUARIO || "admin";
const CLAVE = process.env.APP_CLAVE || "";
const DURACION_MS = Number(process.env.SESION_HORAS || 12) * 3600 * 1000;
const COOKIE = "integrador_sesion";

// Sin APP_SECRETO las sesiones no sobreviven a un reinicio (Passenger reinicia procesos a menudo).
const SECRETO = process.env.APP_SECRETO || randomBytes(32).toString("hex");

export function validarAuth() {
    if (DESACTIVADA) {
        logger.warn("AUTENTICACIÓN DESACTIVADA (AUTH_DESACTIVADA=1). No usar en un servidor público.");
        return;
    }
    if (CLAVE.length < 10) {
        throw new Error("Define APP_CLAVE (mínimo 10 caracteres) en las variables de entorno de la aplicación.");
    }
    if (!process.env.APP_SECRETO) {
        logger.warn("APP_SECRETO no está definido: las sesiones se cerrarán cada vez que la app se reinicie.");
    }
}

const firmar = (texto) => createHmac("sha256", SECRETO).update(texto).digest("base64url");

function iguales(a, b) {
    const x = createHmac("sha256", "cmp").update(String(a)).digest();
    const y = createHmac("sha256", "cmp").update(String(b)).digest();
    return timingSafeEqual(x, y);
}

function crearToken() {
    const cuerpo = Buffer.from(JSON.stringify({ u: USUARIO, exp: Date.now() + DURACION_MS })).toString("base64url");
    return `${cuerpo}.${firmar(cuerpo)}`;
}

function leerCookie(req, nombre) {
    for (const par of (req.headers.cookie || "").split(";")) {
        const [k, ...v] = par.trim().split("=");
        if (k === nombre) return v.join("=");
    }
    return null;
}

function sesionValida(req) {
    const token = leerCookie(req, COOKIE);
    if (!token) return false;
    const [cuerpo, firma] = token.split(".");
    if (!cuerpo || !firma || !iguales(firma, firmar(cuerpo))) return false;
    try {
        const { u, exp } = JSON.parse(Buffer.from(cuerpo, "base64url").toString());
        return u === USUARIO && exp > Date.now();
    } catch {
        return false;
    }
}

// Freno a la fuerza bruta: 5 fallos por IP cada 15 minutos.
const fallos = new Map();
const VENTANA_MS = 15 * 60 * 1000;
const MAX_FALLOS = 5;
function bloqueada(ip) {
    const f = fallos.get(ip);
    if (!f) return false;
    if (Date.now() - f.desde > VENTANA_MS) {
        fallos.delete(ip);
        return false;
    }
    return f.n >= MAX_FALLOS;
}
function anotarFallo(ip) {
    const f = fallos.get(ip);
    if (!f || Date.now() - f.desde > VENTANA_MS) fallos.set(ip, { n: 1, desde: Date.now() });
    else f.n++;
}

const opcionesCookie = (req) => ({
    httpOnly: true,
    sameSite: "Strict",
    secure: process.env.COOKIE_SECURE === "1" || req.secure,
    path: "/",
});

function ponerCookie(res, req, valor, maxAgeMs) {
    const o = opcionesCookie(req);
    const partes = [`${COOKIE}=${valor}`, `Path=${o.path}`, "HttpOnly", `SameSite=${o.sameSite}`, `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
    if (o.secure) partes.push("Secure");
    res.append("Set-Cookie", partes.join("; "));
}

/** Rutas /auth/login, /auth/logout y /auth/sesion. */
export const authRouter = express.Router();

authRouter.post("/login", (req, res) => {
    const ip = req.ip;
    if (bloqueada(ip)) {
        return res.status(429).json({ ok: false, mensaje: "Demasiados intentos. Espera 15 minutos e inténtalo de nuevo." });
    }
    const { usuario, clave } = req.body ?? {};
    const okUsuario = iguales(usuario ?? "", USUARIO);
    const okClave = iguales(clave ?? "", CLAVE);
    if (DESACTIVADA || (okUsuario && okClave && CLAVE)) {
        fallos.delete(ip);
        ponerCookie(res, req, crearToken(), DURACION_MS);
        return res.json({ ok: true });
    }
    anotarFallo(ip);
    logger.warn("Intento de ingreso fallido", { ip });
    res.status(401).json({ ok: false, mensaje: "Usuario o contraseña incorrectos." });
});

authRouter.post("/logout", (req, res) => {
    ponerCookie(res, req, "", 0);
    res.json({ ok: true });
});

authRouter.get("/sesion", (req, res) => {
    res.json({ ok: DESACTIVADA || sesionValida(req) });
});

const PUBLICAS = [/^\/health$/, /^\/login\.html$/, /^\/login\.js$/, /^\/vendor\/bootstrap\//, /^\/auth\//];

/** Middleware: sin sesión válida, las APIs responden 401 y las páginas llevan a /login.html. */
export function exigirSesion(req, res, next) {
    if (DESACTIVADA || PUBLICAS.some((r) => r.test(req.path)) || sesionValida(req)) return next();
    if (req.path.startsWith("/api") || req.path.startsWith("/logs")) {
        return res.status(401).json({ ok: false, mensaje: "Tu sesión terminó. Vuelve a ingresar." });
    }
    res.redirect("/login.html");
}
