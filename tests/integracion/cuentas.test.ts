import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { ADMIN, como, crearAppDePrueba, ingresar, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
let reloj = new Date("2026-03-01T12:00:00Z");
let app: FastifyInstance;
let admin: string;

interface Creado { usuario: { id: string; debeCambiarClave: boolean }; claveTemporal: string }

beforeAll(async () => { await limpiarBase(pool); });
beforeEach(async () => {
  await limpiarBase(pool);
  reloj = new Date("2026-03-01T12:00:00Z");
  app = await crearAppDePrueba(pool, () => reloj);
  admin = (await ingresar(app, ADMIN)).sesion;
});
afterAll(async () => { await pool.end(); });

async function crear(usuario = "lucia", rol = "CAJERO"): Promise<Creado> {
  const respuesta = await como(app, admin, { method: "POST", url: "/api/usuarios", payload: { usuario, nombre: "Lucía", rol } });
  expect(respuesta.statusCode).toBe(201);
  return respuesta.json<Creado>();
}

async function entrar(usuario: string, clave: string) {
  const respuesta = await app.inject({ method: "POST", url: "/auth/clave", payload: { usuario, clave } });
  return {
    estado: respuesta.statusCode, cuerpo: respuesta.body,
    sesion: respuesta.cookies.find((c) => c.name === "sesion")?.value ?? "",
  };
}

const cambiar = (sesion: string, actual: string, nueva: string) =>
  como(app, sesion, { method: "PUT", url: "/api/sesion/clave", payload: { actual, nueva } });

async function eventos(accion: string): Promise<number> {
  const { rows } = await pool.query<{ total: number }>("SELECT count(*)::int total FROM eventos_auditoria WHERE accion = $1", [accion]);
  return rows[0]?.total ?? 0;
}

describe("cuentas locales", () => {
  it("IDE-11 entrega la contraseña temporal solo al crear y la guarda cifrada", async () => {
    const { claveTemporal, usuario } = await crear("Lucia");
    expect(usuario.debeCambiarClave).toBe(true);
    const lista = await como(app, admin, { method: "GET", url: "/api/usuarios" });
    expect(lista.body).not.toContain(claveTemporal);
    expect(lista.body).not.toContain("scrypt");
    const { rows } = await pool.query<{ clave_hash: string }>("SELECT clave_hash FROM usuarios WHERE usuario = 'lucia'");
    expect(rows[0]?.clave_hash).toMatch(/^scrypt\$/u);
    expect((await entrar("LUCIA", claveTemporal)).estado).toBe(200);
  });

  it("IDE-04 solo un ADMIN crea cuentas y no se repite el usuario", async () => {
    const { claveTemporal } = await crear();
    const repetido = await como(app, admin, { method: "POST", url: "/api/usuarios", payload: { usuario: "LUCIA", nombre: "Otra", rol: "CAJERO" } });
    expect(repetido.statusCode).toBe(409);
    const { sesion } = await entrar("lucia", claveTemporal);
    await cambiar(sesion, claveTemporal, "una-clave-larga-1");
    const ajeno = await como(app, sesion, { method: "POST", url: "/api/usuarios", payload: { usuario: "pepe", nombre: "P", rol: "ADMIN" } });
    expect(ajeno.statusCode).toBe(403);
  });

  it("IDE-12 con la temporal solo permite cambiar la contraseña o salir", async () => {
    const { claveTemporal } = await crear();
    const { sesion } = await entrar("lucia", claveTemporal);
    expect((await como(app, sesion, { method: "GET", url: "/api/sesion" })).statusCode).toBe(200);
    expect((await como(app, sesion, { method: "GET", url: "/api/productos" })).statusCode).toBe(403);
    expect((await como(app, sesion, { method: "POST", url: "/api/caja/sesiones", payload: { montoInicial: 0 } })).statusCode).toBe(403);
    expect((await como(app, sesion, { method: "DELETE", url: "/api/sesion" })).statusCode).toBe(204);
  });

  it("IDE-13 cambia la contraseña y cierra las demás sesiones", async () => {
    const { claveTemporal } = await crear();
    const uno = (await entrar("lucia", claveTemporal)).sesion;
    const otro = (await entrar("lucia", claveTemporal)).sesion;
    expect((await cambiar(uno, "equivocada-123", "una-clave-larga-1")).statusCode).toBe(403);
    expect((await cambiar(uno, claveTemporal, "corta")).statusCode).toBe(400);
    expect((await cambiar(uno, claveTemporal, claveTemporal)).statusCode).toBe(400);
    expect((await cambiar(uno, claveTemporal, "una-clave-larga-1")).statusCode).toBe(204);
    expect((await como(app, uno, { method: "GET", url: "/api/productos" })).statusCode).toBe(200);
    expect((await como(app, otro, { method: "GET", url: "/api/sesion" })).statusCode).toBe(401);
    expect((await entrar("lucia", claveTemporal)).estado).toBe(403);
    expect((await entrar("lucia", "una-clave-larga-1")).estado).toBe(200);
  });

  it("IDE-16 limita también los intentos de cambio y cierra la sesión", async () => {
    const { claveTemporal } = await crear();
    const { sesion } = await entrar("lucia", claveTemporal);
    for (let i = 0; i < 5; i += 1) expect((await cambiar(sesion, "equivocada-123", "una-clave-larga-1")).statusCode).toBe(403);
    expect((await como(app, sesion, { method: "GET", url: "/api/sesion" })).statusCode).toBe(401);
    expect((await entrar("lucia", claveTemporal)).estado).toBe(403);
  });

  it("IDE-13 cuenta caracteres reales en la contraseña nueva", async () => {
    const { claveTemporal } = await crear();
    const { sesion } = await entrar("lucia", claveTemporal);
    expect((await cambiar(sesion, claveTemporal, "🔒🔒🔒🔒🔒")).statusCode).toBe(400);
  });

  it("IDE-14 restablece, cierra sesiones y no permite restablecer la propia", async () => {
    const { claveTemporal, usuario } = await crear("jefa", "ADMIN");
    const sesion = (await entrar("jefa", claveTemporal)).sesion;
    await cambiar(sesion, claveTemporal, "una-clave-larga-1");
    const propia = await como(app, sesion, { method: "POST", url: `/api/usuarios/${usuario.id}/clave` });
    expect(propia.statusCode).toBe(409);
    const nueva = await como(app, admin, { method: "POST", url: `/api/usuarios/${usuario.id}/clave` });
    expect(nueva.statusCode).toBe(200);
    expect((await como(app, sesion, { method: "GET", url: "/api/sesion" })).statusCode).toBe(401);
    expect((await entrar("jefa", nueva.json<Creado>().claveTemporal)).estado).toBe(200);
  });

  it("IDE-15 e IDE-16 responde igual y bloquea tras cinco intentos", async () => {
    const { claveTemporal } = await crear();
    const inexistente = await entrar("nadie", "lo-que-sea-123");
    const errada = await entrar("lucia", "lo-que-sea-123");
    expect(errada).toMatchObject({ estado: inexistente.estado, cuerpo: inexistente.cuerpo });
    for (let i = 0; i < 4; i += 1) await entrar("lucia", "lo-que-sea-123");
    const bloqueada = await entrar("lucia", claveTemporal);
    expect(bloqueada).toMatchObject({ estado: 403, cuerpo: inexistente.cuerpo });
    reloj = new Date(reloj.getTime() + 16 * 60_000);
    expect((await entrar("lucia", claveTemporal)).estado).toBe(200);
  });

  it("IDE-03 una cuenta desactivada no entra", async () => {
    const { claveTemporal, usuario } = await crear();
    await como(app, admin, { method: "PATCH", url: `/api/usuarios/${usuario.id}`, payload: { activo: false } });
    expect((await entrar("lucia", claveTemporal)).estado).toBe(403);
  });

  it("IDE-17 audita sin guardar contraseñas", async () => {
    const { claveTemporal, usuario } = await crear();
    const { sesion } = await entrar("lucia", claveTemporal);
    await cambiar(sesion, claveTemporal, "una-clave-larga-1");
    for (let i = 0; i < 5; i += 1) await entrar("lucia", "lo-que-sea-123");
    await como(app, admin, { method: "POST", url: `/api/usuarios/${usuario.id}/clave` });
    for (const accion of ["USUARIO_CREADO", "CLAVE_CAMBIADA", "USUARIO_BLOQUEADO", "CLAVE_RESTABLECIDA"]) {
      expect(await eventos(accion), accion).toBeGreaterThan(0);
    }
    const { rows } = await pool.query<{ todo: string }>("SELECT string_agg(concat(anterior, nuevo), '') todo FROM eventos_auditoria");
    expect(rows[0]?.todo).not.toContain(claveTemporal);
    expect(rows[0]?.todo).not.toContain("scrypt");
  });
});
