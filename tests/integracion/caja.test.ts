import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  exigirSesionCajaAbierta,
  registrarPagosVenta,
  registrarReembolsoAnulacion,
  type PagoCaja,
} from "../../src/caja/index.ts";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { conTransaccion } from "../../src/shared/base-datos/transaccion.ts";
import { ADMIN, como, crearAppDePrueba, ingresar, ingresarCajero, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
const CAJA = "/api/caja/sesiones";
let app: FastifyInstance;
let admin: string;
let cajero: string;
let usuarioId: string;

beforeEach(async () => {
  await limpiarBase(pool);
  app = await crearAppDePrueba(pool);
  admin = (await ingresar(app, ADMIN)).sesion;
  cajero = await ingresarCajero(app, admin);
  const respuesta = await como(app, cajero, { method: "GET", url: "/api/sesion" });
  usuarioId = respuesta.json<{ usuario: { id: string } }>().usuario.id;
});

afterEach(async () => {
  await app.close();
});

afterAll(async () => {
  await pool.end();
});

const abrir = (montoInicial: number, actor = cajero) =>
  como(app, actor, { method: "POST", url: CAJA, payload: { montoInicial } });

async function abrirCaja(montoInicial: number, actor = cajero): Promise<string> {
  const respuesta = await abrir(montoInicial, actor);
  expect(respuesta.statusCode).toBe(201);
  return respuesta.json<{ id: string }>().id;
}

const mover = (id: string, tipo: string, monto: number, motivo = "Movimiento de prueba", actor = cajero) =>
  como(app, actor, { method: "POST", url: `${CAJA}/${id}/movimientos`, payload: { tipo, monto, motivo } });

const cerrar = (id: string, efectivoContado: number, actor = cajero) =>
  como(app, actor, { method: "POST", url: `${CAJA}/${id}/cierre`, payload: { efectivoContado } });

const consultar = (id: string, actor = cajero) =>
  como(app, actor, { method: "GET", url: `${CAJA}/${id}` });

async function vender(pagos: PagoCaja[], vendedorId = usuarioId): Promise<string> {
  const ventaId = randomUUID();
  await conTransaccion(pool, async (db) => {
    const { id: sesionCajaId } = await exigirSesionCajaAbierta(db, vendedorId);
    await registrarPagosVenta(db, { usuarioId: vendedorId, sesionCajaId, ventaId, pagos });
  });
  return ventaId;
}

const reembolsar = (ventaId: string, quienAnula = usuarioId) =>
  conTransaccion(pool, (db) => registrarReembolsoAnulacion(db, { usuarioId: quienAnula, ventaId }));

describe("caja", () => {
  it("CAJ-01 abre una sesión con efectivo inicial no negativo en céntimos enteros", async () => {
    expect((await abrir(-1)).statusCode).toBe(400);
    expect((await abrir(1.5)).statusCode).toBe(400);
    const respuesta = await abrir(0);
    expect(respuesta.statusCode).toBe(201);
    expect(respuesta.json()).toMatchObject({ usuarioId, estado: "ABIERTA", montoInicial: 0, cerradaEn: null });
  });

  it("CAJ-02 solo permite una apertura por usuario incluso si las solicitudes son concurrentes", async () => {
    const respuestas = await Promise.all([abrir(100), abrir(200)]);
    expect(respuestas.map((respuesta) => respuesta.statusCode).sort()).toEqual([201, 409]);
    expect((await abrir(300)).statusCode).toBe(409);
    const abiertas = await pool.query("SELECT id FROM sesiones_caja WHERE usuario_id = $1 AND estado = 'ABIERTA'", [
      usuarioId,
    ]);
    expect(abiertas.rowCount).toBe(1);
  });

  it("CAJ-03 rechaza la venta o anulación sin una sesión abierta", async () => {
    await expect(vender([{ metodo: "EFECTIVO", monto: 500 }])).rejects.toMatchObject({ codigo: "CONFLICTO" });
    await expect(reembolsar(randomUUID())).rejects.toMatchObject({ codigo: "CONFLICTO" });
  });

  it("CAJ-04 calcula el efectivo esperado con pagos, ingresos, egresos y devoluciones", async () => {
    const id = await abrirCaja(1000);
    await vender([{ metodo: "EFECTIVO", monto: 400 }]);
    const anulada = await vender([{ metodo: "EFECTIVO", monto: 600 }, { metodo: "YAPE", monto: 55 }]);
    expect((await mover(id, "INGRESO", 300)).statusCode).toBe(201);
    expect((await mover(id, "EGRESO", 200)).statusCode).toBe(201);
    await expect(reembolsar(anulada)).resolves.toEqual({ sesionCajaId: id, monto: 600 });
    const respuesta = await consultar(id);
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ efectivoEsperado: 1500 });
  });

  it("CAJ-05 conserva el arqueo con su diferencia y habilita una nueva apertura", async () => {
    const id = await abrirCaja(1000);
    const cierre = await cerrar(id, 900);
    expect(cierre.statusCode).toBe(200);
    expect(cierre.json()).toMatchObject({ estado: "CERRADA", efectivoContado: 900, diferencia: -100, efectivoEsperado: 1000 });
    expect(await abrirCaja(200)).not.toBe(id);
    expect((await consultar(id)).json()).toEqual(cierre.json());
  });

  it("CAJ-06 rechaza movimientos, cierres y pagos en una sesión cerrada", async () => {
    const id = await abrirCaja(1000);
    const original = (await cerrar(id, 1000)).json<unknown>();
    expect((await mover(id, "INGRESO", 100)).statusCode).toBe(409);
    expect((await cerrar(id, 900)).statusCode).toBe(409);
    await expect(pool.query("UPDATE sesiones_caja SET estado = 'ABIERTA' WHERE id = $1", [id]))
      .rejects.toThrow("El registro de caja no puede modificarse");
    await expect(pool.query(
      "INSERT INTO pagos_venta_caja (venta_id, sesion_caja_id, efectivo, tarjeta, yape) VALUES ($1, $2, 1, 0, 0)",
      [randomUUID(), id],
    )).rejects.toThrow("La sesión de caja está cerrada");
    await abrirCaja(500);
    await expect(conTransaccion(pool, (db) => registrarPagosVenta(db, {
      usuarioId,
      sesionCajaId: id,
      ventaId: randomUUID(),
      pagos: [{ metodo: "EFECTIVO", monto: 100 }],
    }))).rejects.toMatchObject({ codigo: "CONFLICTO" });
    expect((await consultar(id)).json()).toEqual(original);
  });

  it("CAJ-07 rechaza egresos sin motivo o que exceden el saldo, aun bajo concurrencia", async () => {
    const id = await abrirCaja(1000);
    expect((await mover(id, "EGRESO", 1, "  ")).statusCode).toBe(400);
    expect((await mover(id, "EGRESO", 1, "motivo\0")).statusCode).toBe(400);
    expect((await mover(id, "EGRESO", 1001)).statusCode).toBe(409);
    const respuestas = await Promise.all([mover(id, "EGRESO", 800), mover(id, "EGRESO", 800)]);
    expect(respuestas.map((respuesta) => respuesta.statusCode).sort()).toEqual([201, 409]);
    expect((await consultar(id)).json()).toMatchObject({ efectivoEsperado: 200 });
  });

  it("CAJ-08 registra el reintegro en la sesión de quien anula solo si tiene efectivo", async () => {
    const origen = await abrirCaja(0);
    const venta = await vender([{ metodo: "EFECTIVO", monto: 600 }, { metodo: "TARJETA", monto: 200 }]);
    expect((await cerrar(origen, 600)).statusCode).toBe(200);
    const otro = await ingresarCajero(app, admin, "otro@baratazo.test");
    const actor = await como(app, otro, { method: "GET", url: "/api/sesion" });
    const otroId = actor.json<{ usuario: { id: string } }>().usuario.id;
    const destino = await abrirCaja(500, otro);
    await expect(reembolsar(venta, otroId)).rejects.toMatchObject({ codigo: "CONFLICTO" });
    expect((await mover(destino, "INGRESO", 100, "Fondo de caja", otro)).statusCode).toBe(201);
    await expect(reembolsar(venta, otroId)).resolves.toEqual({ sesionCajaId: destino, monto: 600 });
    await expect(reembolsar(venta, otroId)).rejects.toMatchObject({ codigo: "CONFLICTO" });
    expect((await consultar(destino, otro)).json()).toMatchObject({ efectivoEsperado: 0 });
    expect((await consultar(origen)).json()).toMatchObject({ efectivoEsperado: 600, totalTarjeta: 200 });
    const movimientos = await como(app, otro, { method: "GET", url: `${CAJA}/${destino}/movimientos` });
    expect(movimientos.json()).toMatchObject([
      { tipo: "INGRESO", monto: 100, ventaId: null },
      { tipo: "EGRESO", monto: 600, ventaId: venta, sesionCajaId: destino },
    ]);
    const eventos = await pool.query<{ usuarioId: string }>(
      `SELECT usuario_id AS "usuarioId" FROM eventos_auditoria WHERE accion = 'CAJA_REEMBOLSO' AND entidad_id = $1`,
      [destino],
    );
    expect(eventos.rows).toEqual([{ usuarioId: otroId }]);
  });

  it("CAJ-09 desglosa tarjeta y Yape en el cierre sin sumarlos al efectivo", async () => {
    const id = await abrirCaja(200);
    await vender([
      { metodo: "EFECTIVO", monto: 300 },
      { metodo: "TARJETA", monto: 500 },
      { metodo: "TARJETA", monto: 100 },
      { metodo: "YAPE", monto: 700 },
    ]);
    const sinEfectivo = await vender([{ metodo: "YAPE", monto: 250 }]);
    await expect(reembolsar(sinEfectivo)).resolves.toEqual({ sesionCajaId: id, monto: 0 });
    expect((await cerrar(id, 500)).json()).toMatchObject({ efectivoEsperado: 500, totalTarjeta: 600, totalYape: 950 });
  });

  it("CAJ-05 el cierre y un cobro concurrente se serializan sin perder efectivo", async () => {
    const id = await abrirCaja(100);
    const [cierre, cobro] = await Promise.allSettled([cerrar(id, 100), vender([{ metodo: "EFECTIVO", monto: 50 }])]);
    expect(cierre.status).toBe("fulfilled");
    if (cierre.status === "fulfilled") {
      expect(cierre.value.statusCode).toBe(200);
      const efectivoEsperado = cobro.status === "fulfilled" ? 150 : 100;
      expect(cierre.value.json()).toMatchObject({ estado: "CERRADA", efectivoEsperado, diferencia: 100 - efectivoEsperado });
      if (cobro.status === "rejected") expect(cobro.reason).toMatchObject({ codigo: "CONFLICTO" });
    }
  });

  it("CAJ-10 limita el historial y detalle por rol; las escrituras son del titular", async () => {
    const propia = await abrirCaja(100);
    const ajena = await abrirCaja(200, admin);
    const listar = (actor: string) => como(app, actor, { method: "GET", url: CAJA });
    expect((await listar(cajero)).json<{ id: string }[]>().map(({ id }) => id)).toEqual([propia]);
    expect((await listar(admin)).json<{ id: string }[]>().map(({ id }) => id).sort()).toEqual([propia, ajena].sort());
    expect((await consultar(ajena)).statusCode).toBe(404);
    expect((await consultar(propia, admin)).statusCode).toBe(200);
    expect((await cerrar(propia, 100, admin)).statusCode).toBe(400);
    expect((await listar("")).statusCode).toBe(401);
  });

  it("CAJ-11 audita apertura, movimientos y cierre; una transacción fallida no deja eventos", async () => {
    const id = await abrirCaja(100);
    expect((await mover(id, "INGRESO", 50)).statusCode).toBe(201);
    expect((await mover(id, "EGRESO", 25)).statusCode).toBe(201);
    expect((await mover(id, "EGRESO", 200)).statusCode).toBe(409);
    const venta = await vender([{ metodo: "EFECTIVO", monto: 50 }]);
    await expect(conTransaccion(pool, async (db) => {
      await registrarReembolsoAnulacion(db, { usuarioId, ventaId: venta });
      throw new Error("revertir");
    })).rejects.toThrow("revertir");
    expect((await cerrar(id, 175)).json()).toMatchObject({ diferencia: 0 });
    const eventos = await pool.query<{ accion: string }>(
      "SELECT accion FROM eventos_auditoria WHERE usuario_id = $1 AND accion LIKE 'CAJA_%' ORDER BY id",
      [usuarioId],
    );
    expect(eventos.rows.map(({ accion }) => accion)).toEqual([
      "CAJA_ABIERTA", "CAJA_INGRESO", "CAJA_EGRESO", "CAJA_CERRADA",
    ]);
  });

  it("CAJ-12 permite al ADMIN cerrar una caja ajena con motivo y registra al actor", async () => {
    const id = await abrirCaja(1000);
    const ajena = await abrirCaja(10, admin);
    const cierre = (actor: string, sesion: string, motivo: string) => como(app, actor, {
      method: "POST", url: `${CAJA}/${sesion}/cierre`, payload: { efectivoContado: 900, motivo },
    });
    expect((await cierre(cajero, ajena, "Cierre de turno")).statusCode).toBe(404);
    expect((await cierre(admin, id, "  ")).statusCode).toBe(400);
    const respuesta = await cierre(admin, id, "Fin de turno sin titular");
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ usuarioId, estado: "CERRADA", efectivoContado: 900, diferencia: -100 });
    expect((await cierre(admin, id, "Segundo cierre")).statusCode).toBe(409);
    const adminId = (await como(app, admin, { method: "GET", url: "/api/sesion" })).json<{ usuario: { id: string } }>().usuario.id;
    const eventos = await pool.query<Record<string, unknown>>(
      "SELECT usuario_id, nuevo FROM eventos_auditoria WHERE accion = 'CAJA_CERRADA' AND entidad_id = $1", [id],
    );
    expect(eventos.rows).toMatchObject([{ usuario_id: adminId, nuevo: { usuarioId, motivo: "Fin de turno sin titular" } }]);
  });
});
