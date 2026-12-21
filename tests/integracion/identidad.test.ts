import type { FastifyInstance, InjectOptions } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { crearApp } from "../../src/app.ts";
import type { PerfilGoogle, ProveedorIdentidad } from "../../src/identidad/index.ts";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { conTransaccion } from "../../src/shared/base-datos/transaccion.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
const ADMIN = "admin@baratazo.test";
const CAJERO = "cajero@baratazo.test";
let reloj = new Date("2026-01-01T12:00:00Z");
let app: FastifyInstance;

const proveedor: ProveedorIdentidad = {
  solicitar: (estado) => Promise.resolve({ url: `https://proveedor.test/?state=${estado}`, verificador: "v" }),
  canjear: (codigo) => Promise.resolve<PerfilGoogle>({ correo: codigo, nombre: "Persona de prueba" }),
};

async function ingresar(correo: string) {
  const inicio = await app.inject({ method: "GET", url: "/auth/google" });
  const oauth = inicio.cookies.find((c) => c.name === "oauth")?.value ?? "";
  const estado = new URL(String(inicio.headers.location)).searchParams.get("state") ?? "";
  const retorno = await app.inject({
    method: "GET",
    url: `/auth/google/callback?code=${encodeURIComponent(correo)}&state=${estado}`,
    cookies: { oauth },
  });
  return { estado: retorno.statusCode, sesion: retorno.cookies.find((c) => c.name === "sesion")?.value ?? "" };
}

const como = (sesion: string, opciones: InjectOptions) => app.inject({ ...opciones, cookies: { sesion } });

async function autorizarCajero(admin: string): Promise<string> {
  const respuesta = await como(admin, {
    method: "POST",
    url: "/api/usuarios",
    payload: { correo: CAJERO, nombre: "Caja Uno", rol: "CAJERO" },
  });
  return respuesta.json<{ id: string }>().id;
}

async function contarEventos(accion: string): Promise<number> {
  const resultado = await pool.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM eventos_auditoria WHERE accion = $1",
    [accion],
  );
  return resultado.rows[0]?.total ?? 0;
}

beforeAll(async () => {
  app = await crearApp({
    pool,
    proveedor,
    secretoCookie: "x".repeat(32),
    origenPublico: "http://localhost:3000",
    correoAdminInicial: ADMIN,
    minutosInactividad: 30,
    ahora: () => reloj,
  });
});

beforeEach(async () => {
  reloj = new Date("2026-01-01T12:00:00Z");
  await conTransaccion(pool, async (db) => {
    await db.query("ALTER TABLE eventos_auditoria DISABLE TRIGGER USER");
    await db.query("TRUNCATE eventos_auditoria, sesiones, usuarios");
    await db.query("ALTER TABLE eventos_auditoria ENABLE TRIGGER USER");
  });
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("identidad", () => {
  it("IDE-07 el correo inicial entra como ADMIN cuando no hay usuarios", async () => {
    const { estado, sesion } = await ingresar(ADMIN);
    expect(estado).toBe(302);
    const actual = await como(sesion, { method: "GET", url: "/api/sesion" });
    expect(actual.json()).toMatchObject({ usuario: { rol: "ADMIN" }, modo: "ADMIN" });
  });

  it("IDE-01 un correo autorizado entra en el modo de su rol", async () => {
    const { sesion: admin } = await ingresar(ADMIN);
    await autorizarCajero(admin);
    const { sesion } = await ingresar(CAJERO.toUpperCase());
    const actual = await como(sesion, { method: "GET", url: "/api/sesion" });
    expect(actual.json()).toMatchObject({ usuario: { rol: "CAJERO" }, modo: "CAJA" });
  });

  it("IDE-02 un correo no autorizado es rechazado y no se guarda", async () => {
    await ingresar(ADMIN);
    const { estado, sesion } = await ingresar("intruso@otro.test");
    expect(estado).toBe(403);
    expect(sesion).toBe("");
    const filas = await pool.query("SELECT 1 FROM usuarios WHERE correo = 'intruso@otro.test'");
    expect(filas.rowCount).toBe(0);
  });

  it("IDE-03 desactivar un usuario corta su sesión y su ingreso", async () => {
    const { sesion: admin } = await ingresar(ADMIN);
    const id = await autorizarCajero(admin);
    const { sesion } = await ingresar(CAJERO);
    await como(admin, { method: "PATCH", url: `/api/usuarios/${id}`, payload: { activo: false } });
    expect((await como(sesion, { method: "GET", url: "/api/sesion" })).statusCode).toBe(401);
    expect((await ingresar(CAJERO)).estado).toBe(403);
  });

  it("IDE-04 e IDE-05 un CAJERO no puede usar las rutas de administración", async () => {
    const { sesion: admin } = await ingresar(ADMIN);
    const id = await autorizarCajero(admin);
    const { sesion } = await ingresar(CAJERO);
    const intentos: InjectOptions[] = [
      { method: "GET", url: "/api/usuarios" },
      { method: "POST", url: "/api/usuarios", payload: { correo: "a@b.test", nombre: "A", rol: "ADMIN" } },
      { method: "PATCH", url: `/api/usuarios/${id}`, payload: { rol: "ADMIN" } },
      { method: "PUT", url: "/api/sesion/modo", payload: { modo: "ADMIN" } },
    ];
    for (const intento of intentos) expect((await como(sesion, intento)).statusCode).toBe(403);
  });

  it("IDE-06 la sesión expira por inactividad", async () => {
    const { sesion } = await ingresar(ADMIN);
    reloj = new Date("2026-01-01T12:29:00Z");
    expect((await como(sesion, { method: "GET", url: "/api/sesion" })).statusCode).toBe(200);
    reloj = new Date("2026-01-01T13:00:00Z");
    expect((await como(sesion, { method: "GET", url: "/api/sesion" })).statusCode).toBe(401);
  });

  it("IDE-10 la sesión caduca a las 12 horas aunque se use", async () => {
    const { sesion } = await ingresar(ADMIN);
    const inicio = reloj.getTime();
    for (let minutos = 25; minutos < 12 * 60; minutos += 25) {
      reloj = new Date(inicio + minutos * 60_000);
      expect((await como(sesion, { method: "GET", url: "/api/sesion" })).statusCode).toBe(200);
    }
    reloj = new Date(inicio + 12 * 60 * 60_000);
    expect((await como(sesion, { method: "GET", url: "/api/sesion" })).statusCode).toBe(401);
  });

  it("IDE-08 cambiar de modo conserva la sesión", async () => {
    const { sesion } = await ingresar(ADMIN);
    await como(sesion, { method: "PUT", url: "/api/sesion/modo", payload: { modo: "CAJA" } });
    const actual = await como(sesion, { method: "GET", url: "/api/sesion" });
    expect(actual.json()).toMatchObject({ usuario: { rol: "ADMIN" }, modo: "CAJA" });
  });

  it("IDE-09 alta, cambio de rol y desactivación generan un evento cada uno", async () => {
    const { sesion: admin } = await ingresar(ADMIN);
    const id = await autorizarCajero(admin);
    await como(admin, { method: "PATCH", url: `/api/usuarios/${id}`, payload: { rol: "ADMIN" } });
    await como(admin, { method: "PATCH", url: `/api/usuarios/${id}`, payload: { activo: false } });
    expect(await contarEventos("USUARIO_CREADO")).toBe(2);
    expect(await contarEventos("USUARIO_MODIFICADO")).toBe(2);
  });

  it("no permite quedarse sin ningún ADMIN activo", async () => {
    const { sesion } = await ingresar(ADMIN);
    const actual = await como(sesion, { method: "GET", url: "/api/sesion" });
    const { usuario } = actual.json<{ usuario: { id: string } }>();
    for (const payload of [{ activo: false }, { rol: "CAJERO" }]) {
      const respuesta = await como(sesion, { method: "PATCH", url: `/api/usuarios/${usuario.id}`, payload });
      expect(respuesta.statusCode).toBe(409);
    }
  });

  it("rechaza un estado OAuth que no coincide", async () => {
    const inicio = await app.inject({ method: "GET", url: "/auth/google" });
    const oauth = inicio.cookies.find((c) => c.name === "oauth")?.value ?? "";
    const retorno = await app.inject({
      method: "GET",
      url: `/auth/google/callback?code=${ADMIN}&state=otro`,
      cookies: { oauth },
    });
    expect(retorno.statusCode).toBe(401);
  });

  it("rechaza cambios enviados desde otro origen", async () => {
    const { sesion } = await ingresar(ADMIN);
    const respuesta = await como(sesion, {
      method: "DELETE",
      url: "/api/sesion",
      headers: { origin: "https://otro.test" },
    });
    expect(respuesta.statusCode).toBe(403);
  });

  it("no permite modificar ni borrar eventos de auditoría", async () => {
    await ingresar(ADMIN);
    await expect(pool.query("UPDATE eventos_auditoria SET accion = 'X'")).rejects.toThrow("append only");
    await expect(pool.query("DELETE FROM eventos_auditoria")).rejects.toThrow("append only");
    await expect(pool.query("TRUNCATE eventos_auditoria")).rejects.toThrow("append only");
  });
});
