import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { descontarStockVenta, devolverStockAnulacion } from "../../src/inventario/index.ts";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { conTransaccion } from "../../src/shared/base-datos/transaccion.ts";
import { ADMIN, como, crearAppDePrueba, ingresar, ingresarCajero, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
const RUTA = "/api/inventario";
let app: FastifyInstance;
let admin: string;
let cajero: string;
let adminId: string;
let cajeroId: string;
let primera: string;
let segunda: string;

async function obtenerUsuarioId(sesion: string): Promise<string> {
  const respuesta = await como(app, sesion, { method: "GET", url: "/api/sesion" });
  expect(respuesta.statusCode).toBe(200);
  return respuesta.json<{ usuario: { id: string } }>().usuario.id;
}

async function crearVariantes(): Promise<[string, string]> {
  const categoria = await como(app, admin, { method: "POST", url: "/api/categorias", payload: { nombre: "Memorias" } });
  expect(categoria.statusCode).toBe(201);
  const producto = await como(app, admin, {
    method: "POST",
    url: "/api/productos",
    payload: {
      nombre: "Memoria", marca: "Ficticia", descripcion: "Memoria de prueba",
      categoriaId: categoria.json<{ id: string }>().id,
      variantes: [
        { atributos: { capacidad: "8 GB" }, precioCentimos: 8500 },
        { atributos: { capacidad: "16 GB" }, precioCentimos: 12500 },
      ],
    },
  });
  expect(producto.statusCode).toBe(201);
  const { variantes } = producto.json<{ variantes: [{ id: string }, { id: string }] }>();
  const ids: [string, string] = [variantes[0].id, variantes[1].id];
  return ids[0] < ids[1] ? ids : [ids[1], ids[0]];
}

beforeEach(async () => {
  await limpiarBase(pool);
  app = await crearAppDePrueba(pool);
  admin = (await ingresar(app, ADMIN)).sesion;
  cajero = await ingresarCajero(app, admin);
  adminId = await obtenerUsuarioId(admin);
  cajeroId = await obtenerUsuarioId(cajero);
  [primera, segunda] = await crearVariantes();
});

afterEach(async () => {
  await app.close();
});

afterAll(async () => {
  await pool.end();
});

const mover = (varianteId: string, tipo: string, cantidad: number, motivo = "Conteo de prueba", actor = admin) =>
  como(app, actor, { method: "POST", url: `${RUTA}/${varianteId}/${tipo}`, payload: { cantidad, motivo } });

const fijarMinimo = (varianteId: string, stockMinimo: number, actor = admin) =>
  como(app, actor, { method: "PATCH", url: `${RUTA}/${varianteId}/minimo`, payload: { stockMinimo } });

async function ingresarStock(varianteId: string, cantidad: number): Promise<void> {
  expect((await mover(varianteId, "ingresos", cantidad)).statusCode).toBe(201);
}

async function consultarStock(actor = cajero, sufijo = "") {
  const respuesta = await como(app, actor, { method: "GET", url: `${RUTA}${sufijo}` });
  expect(respuesta.statusCode).toBe(200);
  return respuesta.json<{
    datos: { varianteId: string; stockActual: number; stockMinimo: number }[];
    pagina: number; limite: number; hayMas: boolean;
  }>();
}

async function movimientos(varianteId: string) {
  const respuesta = await como(app, admin, { method: "GET", url: `${RUTA}/${varianteId}/movimientos` });
  expect(respuesta.statusCode).toBe(200);
  return respuesta.json<{
    datos: { tipo: string; cantidad: number; usuarioId: string; ocurridoEn: string; ventaId: string | null }[];
  }>().datos;
}

async function vender(lineas: { varianteId: string; cantidad: number }[], usuarioId = cajeroId): Promise<string> {
  const ventaId = randomUUID();
  await conTransaccion(pool, (db) => descontarStockVenta(db, { ventaId, usuarioId, lineas }));
  return ventaId;
}

const anular = (ventaId: string) => conTransaccion(pool, (db) =>
  devolverStockAnulacion(db, { ventaId, usuarioId: adminId, motivo: "Pedido cancelado" }));

async function esperarBloqueo(titular: number, consultarRival: () => number): Promise<void> {
  const vencimiento = Date.now() + 2_000;
  while (Date.now() < vencimiento) {
    const { rows } = await pool.query<{ bloqueado: boolean }>(
      "SELECT $2::int = ANY(pg_blocking_pids($1)) AS bloqueado", [consultarRival(), titular],
    );
    if (rows[0]?.bloqueado === true) return;
  }
  throw new Error("El segundo vendedor no esperó el bloqueo");
}

async function venderEnConflicto(
  primeraVenta: Parameters<typeof descontarStockVenta>[1],
  segundaVenta: Parameters<typeof descontarStockVenta>[1],
): Promise<void> {
  let resultado: Promise<PromiseSettledResult<void>[]> | undefined;
  await conTransaccion(pool, async (db) => {
    const titular = await db.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    await descontarStockVenta(db, primeraVenta);
    let rivalPid = 0;
    resultado = Promise.allSettled([conTransaccion(pool, async (rival) => {
      const { rows } = await rival.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      rivalPid = rows[0]?.pid ?? 0;
      await descontarStockVenta(rival, segundaVenta);
    })]);
    await esperarBloqueo(titular.rows[0]?.pid ?? 0, () => rivalPid);
  });
  expect(await resultado).toMatchObject([{ status: "rejected", reason: { codigo: "CONFLICTO" } }]);
}

describe("inventario", () => {
  it("INV-01 aumenta el stock por ingreso y guarda el motivo y la auditoría", async () => {
    expect((await mover(primera, "ingresos", 3, "   ")).statusCode).toBe(400);
    expect((await mover(primera, "ingresos", 1.5)).statusCode).toBe(400);
    expect((await mover(primera, "ingresos", 0)).statusCode).toBe(400);
    await ingresarStock(primera, 3);
    expect((await consultarStock()).datos[0]).toMatchObject({ varianteId: primera, stockActual: 3 });
    expect(await movimientos(primera)).toMatchObject([{ tipo: "INGRESO", cantidad: 3, motivo: "Conteo de prueba" }]);
    const eventos = await pool.query(
      "SELECT usuario_id, anterior, nuevo FROM eventos_auditoria WHERE accion = 'STOCK_INGRESO' AND entidad_id = $1",
      [primera],
    );
    expect(eventos.rows).toMatchObject([{ usuario_id: adminId, anterior: { stockActual: 0 }, nuevo: { stockActual: 3 } }]);
  });

  it("INV-02 descuenta las unidades vendidas y consolida líneas de la misma variante", async () => {
    await ingresarStock(primera, 6);
    const ventaId = await vender([{ varianteId: primera, cantidad: 2 }, { varianteId: primera, cantidad: 1 }]);
    expect((await consultarStock()).datos[0]).toMatchObject({ stockActual: 3 });
    expect(await movimientos(primera)).toEqual(expect.arrayContaining([
      expect.objectContaining({ tipo: "VENTA", cantidad: -3, ventaId, usuarioId: cajeroId }),
    ]));
  });

  it("INV-02 impide un segundo descuento de la misma venta aunque envíe otras variantes", async () => {
    await ingresarStock(primera, 2);
    await ingresarStock(segunda, 2);
    const ventaId = randomUUID();
    await venderEnConflicto(
      { ventaId, usuarioId: cajeroId, lineas: [{ varianteId: primera, cantidad: 1 }] },
      { ventaId, usuarioId: adminId, lineas: [{ varianteId: segunda, cantidad: 1 }] },
    );
    expect((await consultarStock()).datos.map(({ stockActual }) => stockActual)).toEqual([1, 2]);
  });

  it("INV-03 rechaza una venta sin stock sin cambiar ninguna de sus variantes", async () => {
    await ingresarStock(primera, 4);
    await expect(vender([{ varianteId: primera, cantidad: 2 }, { varianteId: segunda, cantidad: 1 }]))
      .rejects.toMatchObject({ codigo: "CONFLICTO" });
    expect((await consultarStock()).datos.map(({ stockActual }) => stockActual)).toEqual([4, 0]);
    expect(await movimientos(primera)).toHaveLength(1);
    expect(await movimientos(segunda)).toHaveLength(0);
    await expect(conTransaccion(pool, async (db) => {
      await descontarStockVenta(db, {
        usuarioId: cajeroId, ventaId: randomUUID(), lineas: [{ varianteId: primera, cantidad: 2 }],
      });
      throw new Error("No se registró la venta");
    })).rejects.toThrow("No se registró la venta");
    expect((await consultarStock()).datos[0]).toMatchObject({ stockActual: 4 });
    expect(await movimientos(primera)).toHaveLength(1);
  });

  it("INV-04 devuelve exactamente las unidades de la venta y no duplica la devolución", async () => {
    await ingresarStock(primera, 4);
    await ingresarStock(segunda, 3);
    const ventaId = await vender([{ varianteId: segunda, cantidad: 3 }, { varianteId: primera, cantidad: 2 }]);
    await anular(ventaId);
    await expect(anular(ventaId)).rejects.toMatchObject({ codigo: "CONFLICTO" });
    expect((await consultarStock()).datos.map(({ stockActual }) => stockActual)).toEqual([4, 3]);
    for (const [varianteId, cantidad] of [[primera, 2], [segunda, 3]] as const) {
      const devoluciones = (await movimientos(varianteId)).filter(({ tipo }) => tipo === "ANULACION");
      expect(devoluciones).toMatchObject([{ cantidad, ventaId, usuarioId: adminId, motivo: "Pedido cancelado" }]);
    }
  });

  it("INV-05 rechaza ajustes negativos que superan el stock, incluso por escritura directa", async () => {
    await ingresarStock(primera, 2);
    expect((await mover(primera, "ajustes", -3)).statusCode).toBe(409);
    await expect(pool.query(
      `INSERT INTO movimientos_stock (variante_id, tipo, cantidad, motivo, usuario_id)
       VALUES ($1, 'AJUSTE', -3, 'Conteo de prueba', $2)`, [primera, adminId],
    )).rejects.toMatchObject({ code: "23514" });
    expect((await consultarStock()).datos[0]).toMatchObject({ stockActual: 2 });
    expect(await movimientos(primera)).toHaveLength(1);
    const eventos = () => pool.query("SELECT 1 FROM eventos_auditoria WHERE accion = 'STOCK_AJUSTE'");
    expect((await eventos()).rowCount).toBe(0);
    expect((await mover(primera, "ajustes", -2)).statusCode).toBe(201);
    expect((await consultarStock()).datos[0]).toMatchObject({ stockActual: 0 });
    expect((await eventos()).rowCount).toBe(1);
  });

  it("INV-06 permite que solo un cajero venda la última unidad con pedidos en orden inverso", async () => {
    const otro = await ingresarCajero(app, admin, "otro@baratazo.test");
    const otroId = await obtenerUsuarioId(otro);
    await ingresarStock(primera, 1);
    await ingresarStock(segunda, 2);
    const lineas = [{ varianteId: primera, cantidad: 1 }, { varianteId: segunda, cantidad: 1 }];
    await venderEnConflicto(
      { ventaId: randomUUID(), usuarioId: cajeroId, lineas },
      { ventaId: randomUUID(), usuarioId: otroId, lineas: [...lineas].reverse() },
    );
    expect((await consultarStock()).datos.map(({ stockActual }) => stockActual)).toEqual([0, 1]);
  });

  it("INV-07 pagina las variantes con stock igual o inferior al mínimo", async () => {
    await ingresarStock(primera, 2);
    await ingresarStock(segunda, 1);
    expect((await fijarMinimo(primera, 2)).statusCode).toBe(200);
    expect((await fijarMinimo(segunda, 3)).statusCode).toBe(200);
    const eventos = await pool.query(
      "SELECT usuario_id, anterior, nuevo FROM eventos_auditoria WHERE accion = 'STOCK_MINIMO_CAMBIADO' AND entidad_id = $1",
      [primera],
    );
    expect(eventos.rows).toMatchObject([{ usuario_id: adminId, anterior: { stockMinimo: 0 }, nuevo: { stockMinimo: 2 } }]);
    expect(await consultarStock(cajero, "/stock-bajo?pagina=1&limite=1")).toMatchObject({
      datos: [{ varianteId: primera, stockActual: 2, stockMinimo: 2 }], pagina: 1, limite: 1, hayMas: true,
    });
    expect(await consultarStock(cajero, "/stock-bajo?pagina=2&limite=1")).toMatchObject({
      datos: [{ varianteId: segunda, stockActual: 1, stockMinimo: 3 }], hayMas: false,
    });
    await ingresarStock(primera, 1);
    expect((await consultarStock(cajero, "/stock-bajo")).datos.map(({ varianteId }) => varianteId)).toEqual([segunda]);
  });

  it("INV-08 muestra usuario y fecha por movimiento e impide modificar o truncar el historial", async () => {
    await ingresarStock(primera, 3);
    expect((await mover(primera, "ajustes", 1)).statusCode).toBe(201);
    await anular(await vender([{ varianteId: primera, cantidad: 1 }]));
    const historial = await movimientos(primera);
    expect(historial.map(({ tipo, usuarioId }) => [tipo, usuarioId]).sort()).toEqual([
      ["AJUSTE", adminId], ["ANULACION", adminId], ["INGRESO", adminId], ["VENTA", cajeroId],
    ]);
    expect(historial.every(({ ocurridoEn }) => new Date(ocurridoEn).toISOString() === ocurridoEn)).toBe(true);
    await expect(pool.query("UPDATE movimientos_stock SET cantidad = 9 WHERE variante_id = $1", [primera])).rejects.toThrow();
    await expect(pool.query("DELETE FROM movimientos_stock WHERE variante_id = $1", [primera])).rejects.toThrow();
    await expect(pool.query("TRUNCATE movimientos_stock")).rejects.toThrow();
    await expect(pool.query("UPDATE variantes SET stock_actual = 25 WHERE id = $1", [primera]))
      .rejects.toMatchObject({ code: "23514" });
    expect(await movimientos(primera)).toEqual(historial);
    expect((await consultarStock()).datos[0]).toMatchObject({ stockActual: 4 });
  });

  it("INV-09 permite que un cajero lea stock paginado pero no haga ingresos, ajustes o cambios de mínimo", async () => {
    await ingresarStock(primera, 5);
    expect(await consultarStock(cajero, "?limite=1")).toMatchObject({
      datos: [{ varianteId: primera, stockActual: 5, stockMinimo: 0 }], hayMas: true,
    });
    expect((await mover(primera, "ingresos", 2, "Recepción", cajero)).statusCode).toBe(403);
    expect((await mover(primera, "ajustes", 2, "Conteo físico", cajero)).statusCode).toBe(403);
    expect((await fijarMinimo(primera, 2, cajero)).statusCode).toBe(403);
    expect((await como(app, cajero, { method: "GET", url: `${RUTA}/${primera}/movimientos` })).statusCode).toBe(403);
    expect((await consultarStock()).datos[0]).toMatchObject({ stockActual: 5, stockMinimo: 0 });
    const desactivar = await como(app, admin, {
      method: "PATCH", url: `/api/variantes/${primera}`, payload: { activo: false },
    });
    expect(desactivar.statusCode).toBe(200);
    expect((await consultarStock()).datos.map(({ varianteId }) => varianteId)).toEqual([segunda]);
    expect((await consultarStock(admin)).datos[0]).toMatchObject({ varianteId: primera, stockActual: 5 });
    expect((await app.inject({ method: "GET", url: RUTA })).statusCode).toBe(401);
  });
});
