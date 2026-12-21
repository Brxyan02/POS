import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { ADMIN, como, crearAppDePrueba, ingresar, ingresarCajero, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
const REPORTES = "/api/reportes";
const CAJA = "/api/caja/sesiones";
const RANGO = "desde=2026-01-02&hasta=2026-01-02";
const DNI = "00000021";
const NOMBRE = '  =Producto, "USB"';
let app: Awaited<ReturnType<typeof crearAppDePrueba>>;
let admin: string;
let cajero: string;
let reloj: Date;
let cajaId: string;
let vendedorId: string;
let productoId: string;
let varianteId: string;
let segundaId: string;

const get = (url: string, sesion = admin) => como(app, sesion, { method: "GET", url });
async function post(url: string, payload: Record<string, unknown>, sesion = cajero, estado = 201) {
  const respuesta = await como(app, sesion, { method: "POST", url, payload });
  expect(respuesta.statusCode, respuesta.body).toBe(estado);
  return respuesta;
}

async function vender(fecha: string, pagos: Record<string, unknown>[] = [{ metodo: "TARJETA", monto: 1001 }]) {
  reloj = new Date(fecha);
  return (await post("/api/ventas", { dni: DNI, lineas: [{ varianteId, cantidad: 1 }], pagos })).json<{ id: string }>().id;
}

beforeEach(async () => {
  await limpiarBase(pool);
  reloj = new Date("2026-01-02T04:55:00Z");
  app = await crearAppDePrueba(pool, () => reloj);
  admin = (await ingresar(app, ADMIN)).sesion;
  cajero = await ingresarCajero(app, admin);
  vendedorId = (await get("/api/sesion", cajero)).json<{ usuario: { id: string } }>().usuario.id;
  cajaId = (await post(CAJA, { montoInicial: 3000 })).json<{ id: string }>().id;
  const { id: categoriaId } = (await post("/api/categorias", { nombre: "Accesorios" }, admin)).json<{ id: string }>();
  const producto = (await post("/api/productos", {
    nombre: NOMBRE, marca: "Prueba", descripcion: "", categoriaId,
    variantes: [{ atributos: { color: "rojo" }, precioCentimos: 1001 }, { atributos: { color: "azul" }, precioCentimos: 2000 }],
  }, admin)).json<{ id: string; variantes: [{ id: string }, { id: string }] }>();
  productoId = producto.id;
  varianteId = producto.variantes[0].id;
  segundaId = producto.variantes[1].id;
  for (const id of [varianteId, segundaId]) {
    await post(`/api/inventario/${id}/ingresos`, { cantidad: 10, motivo: "Ingreso de prueba" }, admin);
  }
});

afterEach(async () => app.close());
afterAll(async () => pool.end());

describe("reportes", () => {
  it("REP-01 a REP-03: usa medianoche de Lima, suma pagos mixtos y separa anulaciones", async () => {
    await vender("2026-01-02T04:59:59.999Z");
    await vender("2026-01-02T05:00:00Z", [{ metodo: "EFECTIVO", monto: 1, recibido: 500 }, { metodo: "YAPE", monto: 1000 }]);
    const anulada = await vender("2026-01-02T05:01:00Z");
    await post(`/api/ventas/${anulada}/anulacion`, { motivo: "Error de cobro" }, cajero, 200);
    await vender("2026-01-02T05:02:00Z");

    expect((await get(`${REPORTES}/resumen-dia`)).json()).toMatchObject({
      fecha: "2026-01-02", ventas: 2, totalCentimos: 2002, ticketPromedioCentimos: 1001,
      pagos: [
        { metodo: "EFECTIVO", totalCentimos: 1 }, { metodo: "TARJETA", totalCentimos: 1001 },
        { metodo: "YAPE", totalCentimos: 1000 },
      ],
      anulaciones: [{ ventaId: anulada, totalCentimos: 1001 }],
    });
    expect((await get(`${REPORTES}/ventas-por-dia?desde=2026-01-01&hasta=2026-01-03`)).json()).toMatchObject({
      datos: [
        { fecha: "2026-01-01", ventas: 1, totalCentimos: 1001 },
        { fecha: "2026-01-02", ventas: 2, totalCentimos: 2002 },
        { fecha: "2026-01-03", ventas: 0, totalCentimos: 0 },
      ],
      anulaciones: [{ ventaId: anulada }],
    });
    expect((await get(`${REPORTES}/ventas-por-cajero?${RANGO}`)).json()).toMatchObject({
      datos: [{ vendedorId, ventas: 2, totalCentimos: 2002 }], anulaciones: [{ ventaId: anulada }],
    });
    expect((await get(`${REPORTES}/ventas-por-metodo-pago?${RANGO}`)).json()).toMatchObject({
      datos: [{ totalCentimos: 1 }, { totalCentimos: 1001 }, { totalCentimos: 1000 }],
      anulaciones: [{ ventaId: anulada }],
    });
    expect((await get(`${REPORTES}/historial-cliente?dni=${DNI}&${RANGO}`)).json()).toMatchObject({
      datos: [{ totalCentimos: 1001 }, { totalCentimos: 1001 }], anulaciones: [{ ventaId: anulada }],
    });
    expect((await get(`${REPORTES}/panel`)).json()).toMatchObject({
      fecha: "2026-01-02", ventasHoy: 2, totalHoyCentimos: 2002, anulacionesHoy: 1, variantesStockBajo: 0,
    });
  });

  it("reconcilia el importe por producto y variante tras el descuento de toda la venta", async () => {
    reloj = new Date("2026-01-02T05:00:00Z");
    await post("/api/descuentos", { objetivo: "VENTA", audiencia: "TODOS", tipo: "MONTO", valor: 100 }, admin);
    await post("/api/ventas", {
      dni: DNI, lineas: [{ varianteId, cantidad: 1 }, { varianteId: segundaId, cantidad: 1 }],
      pagos: [{ metodo: "YAPE", monto: 2901 }],
    });
    expect((await get(`${REPORTES}/ventas-por-producto?${RANGO}`)).json()).toMatchObject({
      datos: [{ productoId, unidades: 2, totalCentimos: 2901 }], anulaciones: [],
    });
    const { datos } = (await get(`${REPORTES}/ventas-por-variante?${RANGO}`)).json<{
      datos: { varianteId: string; unidades: number; totalCentimos: number }[];
    }>();
    expect(datos).toEqual(expect.arrayContaining([
      expect.objectContaining({ varianteId, unidades: 1, totalCentimos: 968 }),
      expect.objectContaining({ varianteId: segundaId, unidades: 1, totalCentimos: 1933 }),
    ]));
  });

  it("cuenta en el panel las anulaciones realizadas hoy aunque la venta haya sido ayer", async () => {
    const ventaId = await vender("2026-01-02T04:59:59.999Z");
    reloj = new Date("2026-01-02T05:00:00.000Z");
    await post(`/api/ventas/${ventaId}/anulacion`, { motivo: "Anulación de prueba" }, cajero, 200);
    expect((await get(`${REPORTES}/panel`)).json()).toMatchObject({ anulacionesHoy: 1, ventasHoy: 0 });
    expect((await get(`${REPORTES}/resumen-dia?fecha=2026-01-01`)).json()).toMatchObject({
      ventas: 0, totalCentimos: 0, ticketPromedioCentimos: 0, anulaciones: [{ ventaId }],
    });
  });

  it("REP-04: muestra el cierre registrado y las variantes con stock igual al mínimo", async () => {
    await post(`${CAJA}/${cajaId}/cierre`, { efectivoContado: 2900 }, cajero, 200);
    const respuesta = await get(`${REPORTES}/cuadre-caja`);
    expect(respuesta.statusCode, respuesta.body).toBe(200);
    expect(respuesta.json()).toMatchObject({ datos: [{ sesionCajaId: cajaId, efectivoEsperado: 3000, efectivoContado: 2900, diferencia: -100 }] });
    expect((await como(app, admin, {
      method: "PATCH", url: `/api/inventario/${varianteId}/minimo`, payload: { stockMinimo: 10 },
    })).statusCode).toBe(200);
    expect((await get(`${REPORTES}/stock-bajo`)).json()).toMatchObject({
      datos: [{ varianteId, stockActual: 10, stockMinimo: 10 }],
    });
  });

  it("REP-05 y REP-06: limita los formatos a ADMIN y exporta texto protegido", async () => {
    await vender("2026-01-02T05:00:00Z");
    const rutas = ["resumen-dia", `ventas-por-dia?${RANGO}`, `ventas-por-cajero?${RANGO}`,
      `ventas-por-producto?${RANGO}`, `ventas-por-variante?${RANGO}`, `ventas-por-metodo-pago?${RANGO}`,
      "cuadre-caja", "stock-bajo", `historial-cliente?dni=${DNI}&${RANGO}`, "panel"];
    for (const ruta of rutas) {
      const url = `${REPORTES}/${ruta}`;
      const csv = `${url}${url.includes("?") ? "&" : "?"}formato=csv`;
      expect((await app.inject(url)).statusCode).toBe(401);
      expect((await get(url, cajero)).statusCode).toBe(403);
      expect((await get(csv, cajero)).statusCode).toBe(403);
      if (ruta !== "panel") {
        const respuesta = await get(csv);
        expect(respuesta.statusCode, respuesta.body).toBe(200);
        expect(respuesta.headers["content-type"]).toContain("text/csv");
        expect(respuesta.headers["content-disposition"]).toContain("attachment");
      }
    }
    expect((await get("/api/ventas", cajero)).json()).toMatchObject({ datos: [{ vendedorId }] });
    const csv = await get(`${REPORTES}/ventas-por-producto?${RANGO}&formato=csv`);
    expect(csv.body).toContain(`"'=Producto, ""USB"""`);
    expect((await get(`${REPORTES}/ventas-por-dia?desde=2026-02-29&hasta=2026-03-01`)).statusCode).toBe(400);
    expect((await get(`${REPORTES}/ventas-por-dia?desde=2026-02-01&hasta=2026-01-01`)).statusCode).toBe(400);
  });
});
