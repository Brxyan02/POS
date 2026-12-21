import type { FastifyInstance, InjectOptions } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { obtenerVariantes } from "../../src/catalogo/index.ts";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { ADMIN, como, crearAppDePrueba, ingresar, ingresarCajero, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
let app: FastifyInstance;
let admin: string;
let categoriaId: string;

interface Variante {
  id: string;
  sku: string;
  codigoBarras: string;
  precioCentimos: number;
}

interface Producto {
  id: string;
  imagen: string | null;
  variantes: Variante[];
}

const solicitar = (opciones: InjectOptions) => como(app, admin, opciones);

function datosProducto() {
  return {
    nombre: "Memoria Fury",
    marca: "Kingston",
    categoriaId,
    descripcion: "Memoria para computadora",
    variantes: [
      { atributos: { capacidad: "16 GB" }, precioCentimos: 10990 },
      { atributos: { capacidad: "32 GB" }, precioCentimos: 19990 },
    ],
  };
}

async function crearProducto(cambios: Record<string, unknown> = {}): Promise<Producto> {
  const respuesta = await solicitar({ method: "POST", url: "/api/productos", payload: { ...datosProducto(), ...cambios } });
  expect(respuesta.statusCode).toBe(201);
  return respuesta.json<Producto>();
}

async function cambiarVariante(variante: Variante, payload: Record<string, unknown>) {
  return solicitar({ method: "PATCH", url: `/api/variantes/${variante.id}`, payload });
}

beforeAll(async () => {
  app = await crearAppDePrueba(pool);
});

beforeEach(async () => {
  await limpiarBase(pool);
  admin = (await ingresar(app, ADMIN)).sesion;
  const respuesta = await solicitar({ method: "POST", url: "/api/categorias", payload: { nombre: "Memorias" } });
  expect(respuesta.statusCode).toBe(201);
  categoriaId = respuesta.json<{ id: string }>().id;
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("catálogo", () => {
  it("CAT-01 crea variantes con SKU y código de barras únicos y registra sus altas", async () => {
    const productos = await Promise.all([crearProducto(), crearProducto()]);
    const variantes = productos.flatMap((producto) => producto.variantes);
    expect(variantes).toHaveLength(4);
    expect(new Set(variantes.map(({ sku }) => sku)).size).toBe(4);
    expect(new Set(variantes.map(({ codigoBarras }) => codigoBarras)).size).toBe(4);
    expect(variantes.every(({ sku }) => /^VAR-\d{6,}$/.test(sku))).toBe(true);
    const eventos = await pool.query<{ accion: string; total: number }>(
      `SELECT accion, count(*)::int AS total FROM eventos_auditoria e JOIN usuarios u ON e.usuario_id = u.id
        WHERE u.correo = $1 AND accion IN ('PRODUCTO_CREADO', 'VARIANTE_CREADA')
        GROUP BY accion ORDER BY accion`,
      [ADMIN],
    );
    expect(eventos.rows).toEqual([
      { accion: "PRODUCTO_CREADO", total: 2 },
      { accion: "VARIANTE_CREADA", total: 4 },
    ]);
  });

  it("CAT-02 rechaza un producto sin variantes y no registra el alta", async () => {
    for (const variantes of [[], undefined]) {
      const respuesta = await solicitar({ method: "POST", url: "/api/productos", payload: { ...datosProducto(), variantes } });
      expect(respuesta.statusCode).toBe(400);
    }
    const productos = await solicitar({ method: "GET", url: "/api/productos" });
    expect(productos.json()).toMatchObject({ datos: [] });
    const eventos = await pool.query("SELECT 1 FROM eventos_auditoria WHERE entidad IN ('producto', 'variante')");
    expect(eventos.rowCount).toBe(0);
  });

  it("CAT-03 genera EAN-13 con dígito verificador válido", async () => {
    const { variantes } = await crearProducto();
    for (const { codigoBarras } of variantes) {
      expect(codigoBarras).toMatch(/^\d{13}$/);
      const checksum = Array.from(codigoBarras).reduce(
        (suma, digito, indice) => suma + Number(digito) * (indice % 2 === 0 ? 1 : 3),
        0,
      );
      expect(checksum % 10).toBe(0);
    }
  });

  it("CAT-04 rechaza céntimos no positivos o fraccionarios al crear o editar", async () => {
    const { variantes: [variante] } = await crearProducto();
    if (variante === undefined) throw new Error("Se esperaba una variante");
    for (const precioCentimos of [0, -1, 1.5]) {
      const respuesta = await solicitar({
        method: "POST",
        url: "/api/productos",
        payload: { ...datosProducto(), variantes: [{ atributos: {}, precioCentimos }] },
      });
      expect(respuesta.statusCode).toBe(400);
      expect((await cambiarVariante(variante, { precioCentimos })).statusCode).toBe(400);
    }
  });

  it("CAT-05 oculta variantes inactivas de la venta y las conserva para el historial", async () => {
    const { id, variantes: [primera, segunda] } = await crearProducto();
    if (primera === undefined || segunda === undefined) throw new Error("Se esperaban dos variantes");
    expect((await cambiarVariante(primera, { activo: false })).statusCode).toBe(200);
    const cajero = await ingresarCajero(app, admin);
    const listar = (sesion: string, url: string) => como(app, sesion, { method: "GET", url });
    const venta = await listar(cajero, "/api/variantes");
    expect(venta.json()).toMatchObject({ datos: [{ id: segunda.id }] });
    expect((await listar(cajero, `/api/productos/${id}`)).json()).toMatchObject({ variantes: [{ id: segunda.id }] });
    const historial = await listar(admin, `/api/variantes/${primera.id}?incluirInactivos=true`);
    expect(historial.json()).toMatchObject({ id: primera.id, sku: primera.sku, activo: false });
    expect(await obtenerVariantes(pool, [primera.id])).toMatchObject([{
      id: primera.id, sku: primera.sku, productoNombre: "Memoria Fury", atributos: { capacidad: "16 GB" },
      precioCentimos: primera.precioCentimos, activo: false,
    }]);
    expect((await solicitar({ method: "PATCH", url: `/api/productos/${id}`, payload: { activo: false } })).statusCode).toBe(200);
    expect((await listar(cajero, "/api/variantes")).json()).toMatchObject({ datos: [] });
    expect(await obtenerVariantes(pool, [segunda.id])).toMatchObject([{ id: segunda.id, activo: false }]);
    const eventos = await pool.query(
      `SELECT u.correo, e.accion, e.anterior->'activo' AS anterior, e.nuevo->'activo' AS nuevo
         FROM eventos_auditoria e JOIN usuarios u ON u.id = e.usuario_id
        WHERE e.accion IN ('PRODUCTO_DESACTIVADO', 'VARIANTE_DESACTIVADA') ORDER BY e.id`,
    );
    expect(eventos.rows).toEqual([
      { correo: ADMIN, accion: "VARIANTE_DESACTIVADA", anterior: true, nuevo: false },
      { correo: ADMIN, accion: "PRODUCTO_DESACTIVADO", anterior: true, nuevo: false },
    ]);
  });

  it("CAT-06 permite consultar al CAJERO pero no escribir", async () => {
    const { id, variantes: [variante] } = await crearProducto();
    if (variante === undefined) throw new Error("Se esperaba una variante");
    const cajero = await ingresarCajero(app, admin);
    const intentos: InjectOptions[] = [
      { method: "POST", url: "/api/categorias", payload: { nombre: "Teclados" } },
      { method: "PATCH", url: `/api/categorias/${categoriaId}`, payload: { nombre: "Otra" } },
      { method: "POST", url: "/api/productos", payload: datosProducto() },
      { method: "PATCH", url: `/api/productos/${id}`, payload: { activo: false } },
      { method: "POST", url: "/api/variantes", payload: { productoId: id, atributos: {}, precioCentimos: 100 } },
      { method: "PATCH", url: `/api/variantes/${variante.id}`, payload: { activo: false } },
    ];
    for (const intento of intentos) expect((await como(app, cajero, intento)).statusCode).toBe(403);
    for (const url of ["/api/categorias", "/api/productos", "/api/variantes"]) {
      expect((await como(app, cajero, { method: "GET", url })).statusCode).toBe(200);
      expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
    }
  });

  it("CAT-07 busca por nombre, marca, SKU y código de barras con paginación", async () => {
    const { id, variantes: [variante] } = await crearProducto();
    if (variante === undefined) throw new Error("Se esperaba una variante");
    await crearProducto({ nombre: "Almacenamiento de prueba", marca: "Otra" });
    for (const termino of ["fury", "KINGSTON", variante.sku, variante.codigoBarras]) {
      const productos = await solicitar({ method: "GET", url: `/api/productos?q=${termino}&limite=1` });
      expect(productos.json()).toMatchObject({ datos: [{ id }], pagina: 1, limite: 1, hayMas: false });
      const variantes = await solicitar({ method: "GET", url: `/api/variantes?q=${termino}&limite=1` });
      expect(variantes.json()).toMatchObject({ datos: [{ productoId: id }] });
    }
    const primera = await solicitar({ method: "GET", url: "/api/productos?limite=1" });
    const segunda = await solicitar({ method: "GET", url: "/api/productos?limite=1&pagina=2" });
    expect(primera.json()).toMatchObject({ pagina: 1, hayMas: true });
    expect(segunda.json()).toMatchObject({ datos: [{ id }], pagina: 2, hayMas: false });
    const categorias = await solicitar({ method: "GET", url: "/api/categorias?q=moria" });
    expect(categorias.json()).toMatchObject({ datos: [{ id: categoriaId }] });
  });

  it("CAT-08 audita el precio anterior y nuevo sin duplicar un cambio idéntico", async () => {
    const { variantes: [variante] } = await crearProducto();
    if (variante === undefined) throw new Error("Se esperaba una variante");
    await pool.query(
      "ALTER TABLE eventos_auditoria ADD CONSTRAINT prueba_rechazar_cambio_precio CHECK (accion <> 'VARIANTE_PRECIO_CAMBIADO')",
    );
    try {
      expect((await cambiarVariante(variante, { precioCentimos: 11990 })).statusCode).toBe(500);
      expect(await obtenerVariantes(pool, [variante.id])).toMatchObject([{ precioCentimos: variante.precioCentimos }]);
    } finally {
      await pool.query("ALTER TABLE eventos_auditoria DROP CONSTRAINT prueba_rechazar_cambio_precio");
    }
    for (let intento = 0; intento < 2; intento++) {
      expect((await cambiarVariante(variante, { precioCentimos: 12990 })).statusCode).toBe(200);
    }
    const eventos = await pool.query(
      `SELECT u.correo, anterior, nuevo FROM eventos_auditoria e JOIN usuarios u ON e.usuario_id = u.id
        WHERE entidad = 'variante' AND entidad_id = $1 AND accion = 'VARIANTE_PRECIO_CAMBIADO'`,
      [variante.id],
    );
    expect(eventos.rows).toEqual([{
      correo: ADMIN,
      anterior: { precioCentimos: variante.precioCentimos },
      nuevo: { precioCentimos: 12990 },
    }]);
  });

  it("CAT-09 devuelve imagen nula para que la interfaz use su imagen por defecto", async () => {
    const sinImagen = await crearProducto();
    const conImagen = await crearProducto({ imagen: "/imagenes/fury.webp" });
    expect(sinImagen.imagen).toBeNull();
    expect(conImagen.imagen).toBe("/imagenes/fury.webp");
    expect((await solicitar({ method: "GET", url: `/api/productos/${sinImagen.id}` })).json()).toMatchObject({ imagen: null });
  });
});
