import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearServicioSesiones } from "../../src/identidad/index.ts";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { ADMIN, CAJERO, como, crearAppDePrueba, ingresar, ingresarCajero, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
const RUTA = "/api/auditoria";
let app: Awaited<ReturnType<typeof crearAppDePrueba>>;
let admin: string;
let cajero: string;
let adminId: string;
let cajeroId: string;

const get = (url: string, sesion = admin) => como(app, sesion, { method: "GET", url });
const salir = (sesion: string) => como(app, sesion, { method: "DELETE", url: "/api/sesion" });

beforeEach(async () => {
  await limpiarBase(pool);
  app = await crearAppDePrueba(pool);
  admin = (await ingresar(app, ADMIN)).sesion;
  cajero = await ingresarCajero(app, admin);
  adminId = (await get("/api/sesion")).json<{ usuario: { id: string } }>().usuario.id;
  cajeroId = (await get("/api/sesion", cajero)).json<{ usuario: { id: string } }>().usuario.id;
});

afterEach(async () => app.close());
afterAll(async () => pool.end());

describe("auditoría", () => {
  it("AUD-01: conserva un evento por login y logout, aun con dos cierres simultáneos", async () => {
    await Promise.all([salir(cajero), salir(cajero)]);
    expect((await ingresar(app, "ajeno@baratazo.test")).estado).toBe(403);
    const respuesta = await get(`${RUTA}?usuarioId=${cajeroId}&entidad=usuario`);
    expect(respuesta.statusCode, respuesta.body).toBe(200);
    const evento = { usuarioId: cajeroId, entidad: "usuario", entidadId: cajeroId, anterior: null, nuevo: null };
    expect(respuesta.json()).toMatchObject({
      datos: [{ ...evento, accion: "SESION_CERRADA" }, { ...evento, accion: "SESION_INICIADA" }],
      hayMas: false,
    });
    expect(respuesta.body).not.toContain(cajero);
  });

  it("AUD-02: revierte login y logout cuando no se puede guardar su evento", async () => {
    const sesiones = crearServicioSesiones({ pool, ahora: () => new Date(), correoAdminInicial: ADMIN, minutosInactividad: 30 });
    await pool.query("ALTER TABLE eventos_auditoria ADD CHECK (accion NOT IN ('SESION_INICIADA', 'SESION_CERRADA')) NOT VALID");
    try {
      await expect(sesiones.iniciar({ correo: CAJERO, nombre: "Prueba" })).rejects.toThrow();
      expect((await salir(cajero)).statusCode).toBe(500);
      expect((await get("/api/sesion", cajero)).statusCode).toBe(200);
      expect(await pool.query("SELECT 1 FROM sesiones WHERE usuario_id = $1", [cajeroId])).toMatchObject({ rowCount: 1 });
      expect(await pool.query(
        "SELECT 1 FROM eventos_auditoria WHERE usuario_id = $1 AND accion LIKE 'SESION_%'", [cajeroId],
      )).toMatchObject({ rowCount: 1 });
    } finally {
      await pool.query("ALTER TABLE eventos_auditoria DROP CONSTRAINT eventos_auditoria_accion_check");
    }
  });

  it("AUD-04/AUD-06: combina filtros de Lima, pagina y devuelve valores anteriores y nuevos", async () => {
    await como(app, admin, { method: "PATCH", url: `/api/usuarios/${cajeroId}`, payload: { rol: "ADMIN" } });
    await pool.query(
      `INSERT INTO eventos_auditoria (usuario_id, accion, entidad, entidad_id, ocurrido_en)
       VALUES ($1, 'PRUEBA_FILTRO', 'usuario', $2::uuid::text, '2026-01-02T04:59:59.999Z'),
              ($1, 'PRUEBA_FILTRO', 'usuario', $2::uuid::text, '2026-01-02T05:00:00Z'),
              ($1, 'PRUEBA_FILTRO', 'usuario', $2::uuid::text, '2026-01-02T05:00:00Z'),
              ($1, 'PRUEBA_FILTRO', 'venta', $2::uuid::text, '2026-01-02T05:00:00Z'),
              ($2, 'PRUEBA_FILTRO', 'usuario', $2::uuid::text, '2026-01-02T05:00:00Z'),
              ($1, 'OTRA_ACCION', 'usuario', $2::uuid::text, '2026-01-02T05:00:00Z')`, [adminId, cajeroId],
    );
    const filtro = `${RUTA}?usuarioId=${adminId}&entidad=usuario&accion=PRUEBA_FILTRO&desde=2026-01-02&hasta=2026-01-02&limite=1`;
    const primera = (await get(filtro)).json<{ datos: [{ id: string }]; hayMas: boolean }>();
    const segunda = (await get(`${filtro}&pagina=2`)).json<{ datos: [{ id: string }]; hayMas: boolean }>();
    expect(primera.hayMas).toBe(true);
    expect(segunda.hayMas).toBe(false);
    expect(Number(primera.datos[0].id)).toBeGreaterThan(Number(segunda.datos[0].id));
    expect((await get(`${RUTA}?accion=USUARIO_MODIFICADO`)).json()).toMatchObject({
      datos: [{ usuarioId: adminId, entidadId: cajeroId, anterior: { rol: "CAJERO" }, nuevo: { rol: "ADMIN" } }],
    });
    for (const consulta of ["?usuarioId=incorrecto", "?hasta=2026-02-30", "?limite=101", "?pagina=0"]) {
      expect((await get(`${RUTA}${consulta}`)).statusCode).toBe(400);
    }
  });

  it("AUD-03/AUD-05: no publica escrituras ni permite la consulta a un cajero", async () => {
    expect((await app.inject(RUTA)).statusCode).toBe(401);
    expect((await get(RUTA, cajero)).statusCode).toBe(403);
    for (const method of ["POST", "PATCH", "DELETE"] as const) {
      expect((await como(app, admin, { method, url: RUTA })).statusCode).toBe(404);
    }
  });

  it("oculta los motivos libres de cierres sin perder los datos del arqueo", async () => {
    const caja = await como(app, cajero, { method: "POST", url: "/api/caja/sesiones", payload: { montoInicial: 1000 } });
    const { id } = caja.json<{ id: string }>();
    const cierre = await como(app, admin, {
      method: "POST", url: `/api/caja/sesiones/${id}/cierre`, payload: { efectivoContado: 900, motivo: "Nota interna de prueba" },
    });
    expect(cierre.statusCode).toBe(200);
    const resultado = await get(`${RUTA}?accion=CAJA_CERRADA`);
    expect(resultado.json()).toMatchObject({ datos: [{ usuarioId: adminId, nuevo: { usuarioId: cajeroId, diferencia: -100 } }] });
    expect(resultado.body).not.toContain("Nota interna de prueba");
  });
});
