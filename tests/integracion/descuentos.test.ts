import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { calcularDescuentoVenta, type LineaParaDescuento } from "../../src/descuentos/index.ts";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { conTransaccion } from "../../src/shared/base-datos/transaccion.ts";
import { ADMIN, como, crearAppDePrueba, ingresar, ingresarCajero, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
const RUTA = "/api/descuentos";
const INSTANTE = new Date("2026-06-15T17:00:00Z");
const DNI = "00000001";
const OTRO_DNI = "00000002";
const VENTA = { objetivo: "VENTA", audiencia: "TODOS", tipo: "PORCENTAJE", valor: 10 };
let app: FastifyInstance;
let admin: string;
let varianteId: string;
let otraVarianteId: string;

beforeEach(async () => {
  await limpiarBase(pool);
  app = await crearAppDePrueba(pool);
  admin = (await ingresar(app, ADMIN)).sesion;
  const categoria = await como(app, admin, { method: "POST", url: "/api/categorias", payload: { nombre: "Memorias" } });
  const producto = await como(app, admin, {
    method: "POST",
    url: "/api/productos",
    payload: {
      categoriaId: categoria.json<{ id: string }>().id,
      nombre: "Memoria",
      marca: "Marca",
      descripcion: "",
      variantes: [
        { atributos: { capacidad: "8 GB" }, precioCentimos: 1001 },
        { atributos: { capacidad: "16 GB" }, precioCentimos: 2000 },
      ],
    },
  });
  expect(producto.statusCode).toBe(201);
  const ids = producto.json<{ variantes: [{ id: string }, { id: string }] }>().variantes;
  varianteId = ids[0].id;
  otraVarianteId = ids[1].id;
});

afterEach(async () => {
  await app.close();
});

afterAll(async () => {
  await pool.end();
});

const linea = (id = varianteId, cantidad = 1, precioUnitarioCentimos = 1001): LineaParaDescuento =>
  ({ varianteId: id, cantidad, precioUnitarioCentimos });

const item = (cambios: Record<string, unknown> = {}) => ({ ...VENTA, objetivo: "ITEM", varianteId, ...cambios });

const crear = (payload: Record<string, unknown>, actor = admin) =>
  como(app, actor, { method: "POST", url: RUTA, payload });

async function regla(payload: Record<string, unknown>): Promise<string> {
  const respuesta = await crear(payload);
  expect(respuesta.statusCode).toBe(201);
  const { id } = respuesta.json<{ id: string }>();
  expect(respuesta.headers.location).toBe(`${RUTA}/${id}`);
  return id;
}

const cambiar = (id: string, payload: Record<string, unknown>, actor = admin) =>
  como(app, actor, { method: "PATCH", url: `${RUTA}/${id}`, payload });

const calcular = (lineas: readonly LineaParaDescuento[], dni = DNI, instante = INSTANTE) =>
  conTransaccion(pool, (db) => calcularDescuentoVenta(db, { lineas, dni, instante }));

const sinDescuento = { objetivo: "NINGUNO", descuentoCentimos: 0 };

describe("descuentos", () => {
  it("DES-01 aplica ITEM para todos únicamente a la variante indicada", async () => {
    const reglaId = await regla(item());
    const lineas = [linea(otraVarianteId), linea(varianteId, 5)];
    for (const dni of [DNI, OTRO_DNI]) {
      await expect(calcular(lineas, dni)).resolves.toEqual({
        objetivo: "ITEM", descuentoCentimos: 501, lineas: [{ indiceLinea: 1, reglaId, tipo: "PORCENTAJE", valor: 10, descuentoCentimos: 501 }],
      });
    }
  });

  it("DES-02 limita ITEM a su DNI aunque el cliente aún no esté registrado", async () => {
    const reglaId = await regla(item({ audiencia: "CLIENTE", dni: DNI }));
    await expect(calcular([linea()])).resolves.toMatchObject({ lineas: [{ reglaId }] });
    await expect(calcular([linea()], OTRO_DNI)).resolves.toEqual(sinDescuento);
  });

  it("DES-03 aplica VENTA sobre el total bruto y redondea medio céntimo hacia arriba", async () => {
    const reglaId = await regla(VENTA);
    await expect(calcular([linea(varianteId, 5), linea(otraVarianteId, 1, 1000)], OTRO_DNI)).resolves.toEqual({
      objetivo: "VENTA", descuentoCentimos: 601, reglaId, tipo: "PORCENTAJE", valor: 10,
    });
  });

  it("DES-04 elige solo el mayor ahorro ITEM y desempata reglas por ID", async () => {
    const ids = await Promise.all([regla(item({ valor: 15 })), regla(item({ valor: 15 }))]);
    await regla(item({ tipo: "MONTO", valor: 120 }));
    await expect(calcular([linea()])).resolves.toEqual({
      objetivo: "ITEM",
      descuentoCentimos: 150,
      lineas: [{ indiceLinea: 0, reglaId: ids.sort()[0], tipo: "PORCENTAJE", valor: 15, descuentoCentimos: 150 }],
    });
  });

  it("DES-05 compara la suma ITEM con la mejor VENTA sin combinarlas", async () => {
    const primero = await regla(item({ tipo: "MONTO", valor: 200 }));
    const segundo = await regla(item({ varianteId: otraVarianteId, tipo: "MONTO", valor: 300 }));
    await regla({ ...VENTA, tipo: "MONTO", valor: 500 });
    const venta = await regla({ ...VENTA, tipo: "MONTO", valor: 499 });
    const lineas = [linea(), linea(otraVarianteId)];
    await expect(calcular(lineas)).resolves.toEqual({
      objetivo: "ITEM", descuentoCentimos: 500,
      lineas: [
        { indiceLinea: 0, reglaId: primero, tipo: "MONTO", valor: 200, descuentoCentimos: 200 },
        { indiceLinea: 1, reglaId: segundo, tipo: "MONTO", valor: 300, descuentoCentimos: 300 },
      ],
    });
    expect((await cambiar(venta, { valor: 501 })).statusCode).toBe(200);
    await expect(calcular(lineas)).resolves.toEqual({
      objetivo: "VENTA", descuentoCentimos: 501, reglaId: venta, tipo: "MONTO", valor: 501,
    });
  });

  it("DES-06 ignora reglas inactivas y respeta los extremos inclusivos de vigencia", async () => {
    await regla({ ...VENTA, valor: 100, desde: "2026-06-15T17:00:01Z" });
    await regla({ ...VENTA, valor: 100, hasta: "2026-06-15T16:59:59Z" });
    await regla({ ...VENTA, valor: 100, activa: false });
    const vigente = await regla({ ...VENTA, desde: "2026-06-15T12:00:00-05:00", hasta: "2026-06-15T17:00:00Z" });
    await expect(calcular([linea()])).resolves.toEqual({
      objetivo: "VENTA", descuentoCentimos: 100, reglaId: vigente, tipo: "PORCENTAJE", valor: 10,
    });
    await expect(calcular([linea()], DNI, new Date(INSTANTE.getTime() + 1))).resolves.toEqual(sinDescuento);
  });

  it("DES-07 exige ADMIN para gestionar reglas y no ofrece aplicación manual", async () => {
    const id = await regla(VENTA);
    const cajero = await ingresarCajero(app, admin);
    expect((await crear(VENTA, cajero)).statusCode).toBe(403);
    expect((await cambiar(id, { valor: 2 }, cajero)).statusCode).toBe(403);
    expect((await cambiar(id, { activa: false }, cajero)).statusCode).toBe(403);
    expect((await como(app, cajero, { method: "GET", url: `${RUTA}/${id}` })).statusCode).toBe(403);
    expect((await como(app, cajero, { method: "GET", url: RUTA })).statusCode).toBe(403);
    expect((await como(app, "", { method: "GET", url: RUTA })).statusCode).toBe(401);
    expect((await como(app, cajero, { method: "POST", url: `${RUTA}/${id}/aplicar` })).statusCode).toBe(404);
  });

  it("DES-08 limita cada ahorro a su base y MONTO se aplica una vez por línea", async () => {
    const reglaId = await regla(item({ tipo: "MONTO", valor: 1500 }));
    await expect(calcular([linea()])).resolves.toMatchObject({
      descuentoCentimos: 1001, lineas: [{ reglaId, descuentoCentimos: 1001 }],
    });
    await expect(calcular([linea(varianteId, 2)])).resolves.toMatchObject({ descuentoCentimos: 1500 });
    const venta = await regla({ ...VENTA, tipo: "MONTO", valor: 9999 });
    await expect(calcular([linea()])).resolves.toEqual({ objetivo: "ITEM", descuentoCentimos: 1001, lineas: [
      { indiceLinea: 0, reglaId, tipo: "MONTO", valor: 1500, descuentoCentimos: 1001 },
    ] });
    await expect(calcular([linea(otraVarianteId)])).resolves.toEqual({
      objetivo: "VENTA", descuentoCentimos: 1001, reglaId: venta, tipo: "MONTO", valor: 9999,
    });
  });

  it("DES-09 entrega un snapshot de venta independiente de ediciones y desactivaciones", async () => {
    const reglaId = await regla(VENTA);
    const guardado = await calcular([linea()]);
    expect((await cambiar(reglaId, { valor: 50 })).statusCode).toBe(200);
    expect((await calcular([linea()])).descuentoCentimos).toBe(501);
    expect((await cambiar(reglaId, { activa: false })).statusCode).toBe(200);
    await expect(calcular([linea()])).resolves.toEqual(sinDescuento);
    expect(guardado).toEqual({ objetivo: "VENTA", descuentoCentimos: 100, reglaId, tipo: "PORCENTAJE", valor: 10 });
    const detalle = await como(app, admin, { method: "GET", url: `${RUTA}/${reglaId}` });
    expect(detalle.json()).toMatchObject({ id: reglaId, activa: false, valor: 50 });
    const lista = await como(app, admin, { method: "GET", url: RUTA });
    expect(lista.json()).toMatchObject({ datos: [{ id: reglaId, activa: false }] });
    expect((await como(app, admin, { method: "DELETE", url: `${RUTA}/${reglaId}` })).statusCode).toBe(404);
  });

  it("DES-10 audita creación, cambio y desactivación con el actor y sin DNI", async () => {
    const reglaId = await regla(item({ audiencia: "CLIENTE", dni: DNI }));
    expect((await cambiar(reglaId, { valor: 20, dni: OTRO_DNI })).statusCode).toBe(200);
    expect((await cambiar(reglaId, { valor: 101 })).statusCode).toBe(400);
    expect((await cambiar(reglaId, { activa: false })).statusCode).toBe(200);
    expect((await cambiar(reglaId, { activa: false })).statusCode).toBe(200);
    const sesion = await como(app, admin, { method: "GET", url: "/api/sesion" });
    const usuario = sesion.json<{ usuario: { id: string } }>().usuario;
    const eventos = await pool.query<{ usuario_id: string; accion: string; anterior: unknown; nuevo: unknown }>(
      `SELECT usuario_id, accion, anterior, nuevo FROM eventos_auditoria
        WHERE entidad = 'regla_descuento' AND entidad_id = $1 ORDER BY id`, [reglaId],
    );
    expect(eventos.rows).toMatchObject([
      { usuario_id: usuario.id, accion: "REGLA_DESCUENTO_CREADA", anterior: null, nuevo: { activa: true, valor: 10 } },
      {
        usuario_id: usuario.id, accion: "REGLA_DESCUENTO_MODIFICADA",
        anterior: { valor: 10 }, nuevo: { valor: 20, cambioDni: true },
      },
      { usuario_id: usuario.id, accion: "REGLA_DESCUENTO_DESACTIVADA", anterior: { activa: true }, nuevo: { activa: false } },
    ]);
    for (const evento of eventos.rows) {
      expect(evento.anterior ?? {}).not.toHaveProperty("dni");
      expect(evento.nuevo).not.toHaveProperty("dni");
    }
  });

  it("rechaza objetivos, audiencias, importes y rangos incoherentes", async () => {
    for (const datos of [
      { ...VENTA, varianteId }, { ...VENTA, audiencia: "CLIENTE" }, { ...VENTA, dni: DNI },
      { ...VENTA, valor: 0 }, { ...VENTA, valor: 1.5 },
      { ...VENTA, desde: "2026-06-15T12:00:00" },
      { ...VENTA, desde: "2026-06-16T00:00:00Z", hasta: "2026-06-15T00:00:00Z" },
      item({ varianteId: null }), item({ audiencia: "CLIENTE", dni: "inválido" }),
    ]) {
      expect((await crear(datos)).statusCode).toBe(400);
    }
    expect((await crear(item({ varianteId: randomUUID() }))).statusCode).toBe(404);
    expect((await cambiar(randomUUID(), { valor: 50 })).statusCode).toBe(404);
  });
});
