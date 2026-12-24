// Etapa 7 — Despliegue en cPanel (Application Manager / Passenger) y acceso con login.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { etapa, raiz } from "./ayudas/etapa.mjs";
import { arrancarServidor, pedir } from "./ayudas/servidor.mjs";

const E = etapa(7);
const existe = (f) => existsSync(path.join(raiz, f));

test("7.1 existe app.js (arranque para Passenger) y carga el módulo ESM", E, () => {
    assert.ok(existe("app.js"));
    assert.match(readFileSync(path.join(raiz, "app.js"), "utf8"), /import\("\.\/importador_facturas_manual\.mjs"\)/);
});

test("7.2 pg está en el lockfile y better-sqlite3 ya no", E, () => {
    const lock = JSON.parse(readFileSync(path.join(raiz, "package-lock.json"), "utf8"));
    assert.ok(lock.packages["node_modules/pg"]);
    assert.ok(!lock.packages["node_modules/better-sqlite3"]);
});

test("7.3 guía de despliegue en cPanel", E, () => {
    assert.ok(existe("DESPLIEGUE-CPANEL.md"));
});

test("7.4 con login activo: sin sesión 401 / redirección; con clave correcta entra; /health es público", E, async () => {
    const srv = await arrancarServidor({ env: { AUTH_DESACTIVADA: "0", APP_CLAVE: "clave-de-prueba-123", APP_USUARIO: "admin", APP_SECRETO: "s".repeat(32) } });
    try {
        assert.equal((await pedir(`${srv.url}/health`)).status, 200);
        assert.equal((await pedir(`${srv.url}/api/config`)).status, 401);
        assert.equal((await pedir(`${srv.url}/logs/facturas`)).status, 401);
        const pagina = await fetch(`${srv.url}/`, { redirect: "manual" });
        assert.equal(pagina.status, 302);
        assert.equal(pagina.headers.get("location"), "/login.html");
        assert.equal((await fetch(`${srv.url}/login.html`)).status, 200);

        const mal = await pedir(`${srv.url}/auth/login`, { method: "POST", body: { usuario: "admin", clave: "otra" } });
        assert.equal(mal.status, 401);

        const bien = await fetch(`${srv.url}/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usuario: "admin", clave: "clave-de-prueba-123" }),
        });
        assert.equal(bien.status, 200);
        const cookie = bien.headers.get("set-cookie");
        assert.match(cookie, /HttpOnly/);
        assert.match(cookie, /SameSite=Strict/);
        const conSesion = await fetch(`${srv.url}/api/config`, { headers: { cookie: cookie.split(";")[0] } });
        assert.equal(conSesion.status, 200);

        const falsa = await fetch(`${srv.url}/api/config`, { headers: { cookie: "integrador_sesion=abc.def" } });
        assert.equal(falsa.status, 401);
    } finally {
        await srv.parar();
    }
});

test("7.5 sin APP_CLAVE y sin AUTH_DESACTIVADA la app se niega a arrancar", E, async () => {
    await assert.rejects(arrancarServidor({ env: { AUTH_DESACTIVADA: "0", APP_CLAVE: "" } }));
});
