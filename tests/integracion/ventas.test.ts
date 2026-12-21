import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConsultarDni } from "../../src/clientes/index.ts";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { ADMIN, como, crearAppDePrueba, ingresar, ingresarCajero, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
const RUTA = "/api/ventas";
const CAJA = "/api/caja/sesiones";
const DNI = "00000021";
const consulta = vi.fn<ConsultarDni>();
let app: Awaited<ReturnType<typeof crearAppDePrueba>>;
let admin: string;
let cajero: string;
let otro: string;
let productoId: string;
let varianteId: string;
let otraVarianteId: string;
let sku: string;
let reloj: Date;

const get = (url: string, actor = cajero) => como(app, actor, { method: "GET", url });
const post = (url: string, payload: Record<string, unknown>, actor = cajero) =>
  como(app, actor, { method: "POST", url, payload });
const patch = (url: string, payload: Record<string, unknown>) =>
  como(app, admin, { method: "PATCH", url, payload });
const caja = (actor = cajero, montoInicial = 3000) => post(CAJA, { montoInicial }, actor);
const efectivo = (monto = 1001, recibido = monto) => ({ metodo: "EFECTIVO", monto, recibido });
const linea = (id = varianteId, cantidad = 1) => ({ varianteId: id, cantidad });
const vender = (cambios: Record<string, unknown> = {}, actor = cajero) =>
  post(RUTA, { dni: DNI, lineas: [linea()], pagos: [efectivo()], ...cambios }, actor);
const anular = (id: string, actor = cajero) => post(`${RUTA}/${id}/anulacion`, { motivo: "Error de cobro" }, actor);

async function usuarioId(actor: string) {
  return (await get("/api/sesion", actor)).json<{ usuario: { id: string } }>().usuario.id;
}

async function stock(id = varianteId): Promise<number | undefined> {
  const { rows } = await pool.query<{ stock_actual: number }>("SELECT stock_actual FROM variantes WHERE id = $1", [id]);
  return rows[0]?.stock_actual;
}

async function confirmar(cambios: Record<string, unknown> = {}, actor = cajero) {
  const respuesta = await vender(cambios, actor);
  expect(respuesta.statusCode, respuesta.body).toBe(201);
  return respuesta.json<{ id: string; correlativo: number }>();
}

async function crearRegla(cambios: Record<string, unknown>) {
  const respuesta = await post("/api/descuentos", { objetivo: "VENTA", audiencia: "TODOS", tipo: "MONTO", valor: 100, ...cambios }, admin);
  expect(respuesta.statusCode, respuesta.body).toBe(201);
  return respuesta.json<{ id: string }>().id;
}

beforeEach(async () => {
  reloj = new Date("2026-01-01T12:00:00Z");
  consulta.mockReset().mockResolvedValue({ tipo: "ENCONTRADO", nombres: "Cliente", apellidos: "De prueba" });
  await limpiarBase(pool);
  app = await crearAppDePrueba(pool, () => reloj, consulta);
  admin = (await ingresar(app, ADMIN)).sesion;
  cajero = await ingresarCajero(app, admin);
  otro = await ingresarCajero(app, admin, "otro@baratazo.test");
  const categoria = await post("/api/categorias", { nombre: "Memorias" }, admin);
  const producto = await post("/api/productos", {
    categoriaId: categoria.json<{ id: string }>().id,
    nombre: "Memoria",
    marca: "Marca",
    descripcion: "",
    variantes: [
      { atributos: { capacidad: "8 GB" }, precioCentimos: 1001 },
      { atributos: { capacidad: "16 GB" }, precioCentimos: 2000 },
    ],
  }, admin);
  expect(producto.statusCode).toBe(201);
  const creado = producto.json<{ id: string; variantes: [{ id: string; sku: string }, { id: string }] }>();
  productoId = creado.id;
  varianteId = creado.variantes[0].id;
  sku = creado.variantes[0].sku;
  otraVarianteId = creado.variantes[1].id;
  expect((await post(`/api/inventario/${varianteId}/ingresos`, { cantidad: 10, motivo: "Ingreso de prueba" }, admin)).statusCode).toBe(201);
  expect((await caja()).statusCode).toBe(201);
});

afterEach(async () => app.close());
afterAll(async () => pool.end());

describe("ventas", () => {
  it("VEN-01 completa una venta, descuenta stock y asigna el siguiente correlativo", async () => {
    const venta = await confirmar();
    expect(venta).toMatchObject({ serie: "I001", correlativo: 1, estado: "COMPLETADA", totalCentimos: 1001 });
    expect(await stock()).toBe(9);
    expect((await confirmar()).correlativo).toBe(2);
    expect((await vender({}, otro)).statusCode).toBe(409);
  });

  it("VEN-02 rechaza líneas o pagos faltantes, repetidos o incorrectos y precios del cliente", async () => {
    for (const cambios of [
      { lineas: [] }, { pagos: [] }, { pagos: [efectivo(1000)] }, { pagos: [efectivo(1001, 1000)] },
      { lineas: [linea(), linea(varianteId.toUpperCase())] },
      { lineas: [{ ...linea(), precioUnitarioCentimos: 1 }] }, { dni: "0000" },
    ]) expect((await vender(cambios)).statusCode).toBe(400);
    expect(await stock()).toBe(10);
  });

  it("VEN-03 guarda el efectivo recibido y el vuelto sin inflar el saldo de caja", async () => {
    const venta = await confirmar({ pagos: [efectivo(1001, 1200)] });
    expect(venta).toMatchObject({ pagos: [{ metodo: "EFECTIVO", monto: 1001, recibido: 1200, vuelto: 199 }] });
    expect((await get(CAJA)).json()).toMatchObject([{ efectivoEsperado: 4001 }]);
  });

  it("VEN-04 registra los tres métodos de un pago mixto y calcula el vuelto de su parte en efectivo", async () => {
    const pagos = [efectivo(101, 200), { metodo: "TARJETA", monto: 400 }, { metodo: "YAPE", monto: 500 }];
    expect(await confirmar({ pagos })).toMatchObject({ pagos: [{ ...pagos[0], vuelto: 99 }, pagos[1], pagos[2]] });
    expect((await get(CAJA)).json()).toMatchObject([{ efectivoEsperado: 3101, totalTarjeta: 400, totalYape: 500 }]);
  });

  it("VEN-05 redondea la base al céntimo y emite el comprobante interno", async () => {
    const { id } = await confirmar();
    expect((await get(`${RUTA}/${id}/comprobante`)).json()).toMatchObject({
      numero: "I001-1", baseImponibleCentimos: 848, igvCentimos: 153, totalCentimos: 1001,
      cliente: { dni: DNI, nombres: "Cliente", apellidos: "De prueba" },
      lineas: [{ sku, nombre: "Memoria", cantidad: 1, importeCentimos: 1001 }],
      nota: "Comprobante interno sin validez tributaria",
    });
  });

  it("VEN-06 asigna correlativos consecutivos en cobros simultáneos", async () => {
    expect((await caja(otro)).statusCode).toBe(201);
    expect((await post(`/api/inventario/${otraVarianteId}/ingresos`, { cantidad: 3, motivo: "Ingreso de prueba" }, admin)).statusCode).toBe(201);
    const otra = { lineas: [linea(otraVarianteId)], pagos: [efectivo(2000)] };
    const ventas = await Promise.all([confirmar(), confirmar(otra, otro), confirmar(), confirmar(otra, otro)]);
    expect(ventas.map(({ correlativo }) => correlativo).sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
    expect(await stock()).toBe(8);
    expect(await stock(otraVarianteId)).toBe(1);
  });

  it("VEN-07 revierte stock, caja y auditoría y no consume el correlativo si falta stock", async () => {
    expect((await vender({ lineas: [linea(), linea(otraVarianteId)], pagos: [efectivo(3001)] })).statusCode).toBe(409);
    expect(await stock()).toBe(10);
    expect((await get(CAJA)).json()).toMatchObject([{ efectivoEsperado: 3000 }]);
    expect(await pool.query("SELECT 1 FROM eventos_auditoria WHERE entidad = 'venta'")).toMatchObject({ rowCount: 0 });
    expect((await confirmar()).correlativo).toBe(1);
  });

  it("VEN-08 anula la venta, guarda el motivo y devuelve stock y efectivo", async () => {
    const { id } = await confirmar();
    const respuesta = await anular(id);
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({
      estado: "ANULADA", anulacion: { usuarioId: await usuarioId(cajero), motivo: "Error de cobro" },
    });
    expect(await stock()).toBe(10);
    expect((await get(CAJA)).json()).toMatchObject([{ efectivoEsperado: 3000 }]);
  });

  it("VEN-09 anula una sola vez aún con solicitudes concurrentes", async () => {
    const { id } = await confirmar();
    const respuestas = await Promise.all([anular(id), anular(id)]);
    expect(respuestas.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    expect(await stock()).toBe(10);
  });

  it("VEN-10 rechaza anular si quien anula no tiene su propia caja abierta", async () => {
    const { id } = await confirmar();
    expect((await anular(id, otro)).statusCode).toBe(409);
    expect((await get(`${RUTA}/${id}`)).json()).toMatchObject({ estado: "COMPLETADA", anulacion: null });
    expect(await stock()).toBe(9);
  });

  it("VEN-11 registra a ambos cajeros y el reembolso en la caja de quien anula", async () => {
    const sesion = await caja(otro);
    const destino = sesion.json<{ id: string }>().id;
    const { id } = await confirmar();
    expect((await anular(id, otro)).statusCode).toBe(200);
    expect((await get(`${RUTA}/${id}`)).json()).toMatchObject({
      vendedorId: await usuarioId(cajero),
      anulacion: { usuarioId: await usuarioId(otro), sesionCajaId: destino },
    });
    expect((await get(`${CAJA}/${destino}/movimientos`, otro)).json()).toMatchObject([{ monto: 1001, tipo: "EGRESO", ventaId: id }]);
    expect((await get(CAJA)).json()).toMatchObject([{ efectivoEsperado: 4001 }]);
  });

  it("VEN-12 conserva el catálogo y la regla aplicados y rechaza productos o variantes inactivos", async () => {
    const reglaId = await crearRegla({ objetivo: "ITEM", varianteId, tipo: "PORCENTAJE", valor: 10 });
    const { id } = await confirmar({ pagos: [efectivo(901)] });
    expect((await patch(`/api/productos/${productoId}`, { nombre: "Renombrado", activo: false })).statusCode).toBe(200);
    expect((await vender()).statusCode).toBe(409);
    expect((await patch(`/api/productos/${productoId}`, { activo: true })).statusCode).toBe(200);
    expect((await patch(`/api/variantes/${varianteId}`, { precioCentimos: 2000, activo: false })).statusCode).toBe(200);
    expect((await vender()).statusCode).toBe(409);
    expect((await patch(`/api/descuentos/${reglaId}`, { valor: 50, activa: false })).statusCode).toBe(200);
    expect((await get(`${RUTA}/${id}`)).json()).toMatchObject({
      lineas: [{ nombre: "Memoria", sku, precioUnitarioCentimos: 1001, importeCentimos: 901, descuento: {
        reglaId, tipo: "PORCENTAJE", valor: 10, descuentoCentimos: 100,
      } }],
    });
  });

  it("VEN-13 pagina el historial según el rol y protege detalle y comprobante", async () => {
    await caja(otro);
    const propia = await confirmar();
    const ajena = await confirmar({}, otro);
    expect((await get(RUTA)).json()).toMatchObject({ datos: [{ id: propia.id }], hayMas: false });
    expect((await get(`${RUTA}?limite=1`, admin)).json()).toMatchObject({ datos: [{ id: ajena.id }], pagina: 1, hayMas: true });
    expect((await get(`${RUTA}?limite=1&pagina=2`, admin)).json()).toMatchObject({ datos: [{ id: propia.id }], hayMas: false });
    expect((await get(`${RUTA}/${ajena.id}`)).statusCode).toBe(404);
    expect((await get(`${RUTA}/${ajena.id}/comprobante`)).statusCode).toBe(404);
    expect((await get(RUTA, "")).statusCode).toBe(401);
  });

  it("VEN-14 audita venta, descuento y anulación sin copiar datos del cliente", async () => {
    const reglaId = await crearRegla({ audiencia: "CLIENTE", dni: DNI });
    const { id } = await confirmar({ pagos: [efectivo(901)] });
    expect((await post(`${RUTA}/${id}/anulacion`, { motivo: `Referencia ${DNI}` })).statusCode).toBe(200);
    const { rows } = await pool.query<Record<string, unknown>>(
      "SELECT accion, usuario_id, anterior, nuevo FROM eventos_auditoria WHERE entidad = 'venta' AND entidad_id = $1 ORDER BY id",
      [id],
    );
    const actor = await usuarioId(cajero);
    expect(rows).toMatchObject([
      { accion: "VENTA_COMPLETADA", usuario_id: actor },
      { accion: "VENTA_DESCUENTO_APLICADO", usuario_id: actor, nuevo: { reglaId, tipo: "MONTO", valor: 100, descuentoCentimos: 100 } },
      { accion: "VENTA_ANULADA", usuario_id: actor, anterior: { estado: "COMPLETADA" }, nuevo: { estado: "ANULADA" } },
    ]);
    expect(JSON.stringify(rows)).not.toContain(DNI);
  });

  it("CLI-03 vende durante una caída de RENIEC y la reimpresión incorpora el nombre verificado", async () => {
    consulta.mockResolvedValueOnce({ tipo: "NO_DISPONIBLE" });
    const venta = await confirmar();
    expect(venta).toMatchObject({ cliente: { dni: DNI, estado: "PENDIENTE" } });
    const ruta = `${RUTA}/${venta.id}/comprobante`;
    expect((await get(ruta)).json<{ cliente: unknown }>().cliente).toEqual({ dni: DNI, estado: "PENDIENTE" });
    reloj = new Date(reloj.getTime() + 15 * 60_000);
    await app.clientes.reintentarPendientes();
    expect((await get(ruta)).json()).toMatchObject({ cliente: { dni: DNI, estado: "VERIFICADO", nombres: "Cliente" } });
  });

  it("CLI-07 filtra el historial de compras por DNI sin exponer las de otros cajeros", async () => {
    await caja(otro);
    const propia = await confirmar();
    await confirmar({ dni: "00000022" });
    const ajena = await confirmar({}, otro);
    const ruta = `${RUTA}?dni=${DNI}`;
    expect((await get(ruta)).json()).toMatchObject({ datos: [{ id: propia.id }] });
    expect((await get(ruta, admin)).json()).toMatchObject({ datos: [{ id: ajena.id }, { id: propia.id }] });
    expect((await get(`${RUTA}?dni=1`, admin)).statusCode).toBe(400);
  });

  it("solo admite un pago de EFECTIVO de cero para una venta gratis", async () => {
    const reglaId = await crearRegla({ tipo: "PORCENTAJE", valor: 100 });
    expect((await vender({ pagos: [{ metodo: "YAPE", monto: 0 }] })).statusCode).toBe(400);
    expect((await vender({ pagos: [efectivo(0, 10)] })).statusCode).toBe(400);
    expect(await confirmar({ pagos: [efectivo(0)] })).toMatchObject({
      totalCentimos: 0, descuentoVenta: { reglaId, descuentoCentimos: 1001 },
      pagos: [{ metodo: "EFECTIVO", monto: 0, recibido: 0, vuelto: 0 }],
    });
  });

  it("rechaza la misma solicitud de cobro aun si llega dos veces en paralelo", async () => {
    const solicitudId = randomUUID();
    const respuestas = await Promise.all([vender({ solicitudId }), vender({ solicitudId })]);
    expect(respuestas.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
    const ubicacion = respuestas.find(({ statusCode }) => statusCode === 201)?.headers.location;
    expect(ubicacion).toMatch(/^\/api\/ventas\//u);
    expect(respuestas.find(({ statusCode }) => statusCode === 409)?.headers.location).toBe(ubicacion);
    expect(await stock()).toBe(9);
    expect((await confirmar()).correlativo).toBe(2);
  });

  it("impide cobrar si se desactiva al vendedor durante la consulta al proveedor", async () => {
    const id = await usuarioId(cajero);
    consulta.mockImplementationOnce(async () => {
      expect((await patch(`/api/usuarios/${id}`, { activo: false })).statusCode).toBe(200);
      return { tipo: "NO_DISPONIBLE" };
    });
    expect((await vender()).statusCode).toBe(403);
    expect(await stock()).toBe(10);
  });

  it("no permite modificar, extender, borrar o truncar una venta registrada", async () => {
    const { id } = await confirmar();
    const inmutable = "El registro de venta no puede modificarse";
    await expect(pool.query("UPDATE ventas SET correlativo = 99 WHERE id = $1", [id])).rejects.toThrow(inmutable);
    await expect(pool.query("UPDATE lineas_venta SET nombre = 'Otro' WHERE venta_id = $1", [id])).rejects.toThrow(inmutable);
    await expect(pool.query("DELETE FROM pagos_venta WHERE venta_id = $1", [id])).rejects.toThrow(inmutable);
    await expect(pool.query(
      "INSERT INTO pagos_venta (venta_id, orden, metodo, monto) VALUES ($1, 9, 'YAPE', 1)", [id],
    )).rejects.toThrow(inmutable);
    expect((await anular(id)).statusCode).toBe(200);
    await expect(pool.query("UPDATE anulaciones_venta SET motivo = 'Otro' WHERE venta_id = $1", [id])).rejects.toThrow(inmutable);
    await expect(pool.query("UPDATE ventas SET estado = 'COMPLETADA' WHERE id = $1", [id])).rejects.toThrow(inmutable);
    await expect(pool.query("UPDATE correlativos_venta SET ultimo = 99 WHERE serie = 'I001'")).rejects.toThrow(inmutable);
    await expect(pool.query("TRUNCATE ventas CASCADE")).rejects.toThrow(inmutable);
  });

  it("cotiza el total con los descuentos aplicados sin registrar nada", async () => {
    await crearRegla({ tipo: "MONTO", valor: 1 });
    const respuesta = await post(`${RUTA}/cotizacion`, { dni: DNI, lineas: [linea(varianteId, 2)] });
    expect(respuesta.statusCode, respuesta.body).toBe(200);
    expect(respuesta.json()).toMatchObject({
      totalCentimos: 2001, descuentoVenta: { descuentoCentimos: 1 },
      lineas: [{ varianteId, sku, importeCentimos: 2002, descuento: null }],
    });
    expect(await stock()).toBe(10);
    expect((await get(RUTA)).json<{ datos: unknown[] }>().datos).toEqual([]);
    await confirmar({ lineas: [linea(varianteId, 2)], pagos: [efectivo(2001)] });
  });

  it("solo cotiza en modo caja y con datos válidos", async () => {
    expect((await post(`${RUTA}/cotizacion`, { dni: "123", lineas: [linea()] })).statusCode).toBe(400);
    expect((await post(`${RUTA}/cotizacion`, { dni: DNI, lineas: [linea(randomUUID())] })).statusCode).toBe(404);
    await como(app, admin, { method: "PUT", url: "/api/sesion/modo", payload: { modo: "ADMIN" } });
    expect((await post(`${RUTA}/cotizacion`, { dni: DNI, lineas: [linea()] }, admin)).statusCode).toBe(403);
  });

  it("muestra los nombres de quien vende y de quien anula", async () => {
    const { id } = await confirmar();
    expect((await caja(otro)).statusCode).toBe(201);
    expect((await anular(id, otro)).statusCode).toBe(200);
    const esperado = { vendedorNombre: "Caja", anulacion: { usuarioNombre: "Caja" } };
    expect((await get(`${RUTA}/${id}`)).json()).toMatchObject(esperado);
    expect((await get(`${RUTA}/${id}/comprobante`)).json()).toMatchObject(esperado);
    expect((await get(RUTA)).json<{ datos: unknown[] }>().datos).toMatchObject([
      { vendedorNombre: "Caja", anuladorNombre: "Caja" },
    ]);
  });
});
