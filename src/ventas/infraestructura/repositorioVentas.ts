import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import type { Anulacion, LiquidacionVenta, LineaVenta, PagoVenta, ResumenVenta, Venta } from "../dominio/venta.ts";

const RESUMEN = `v.id, v.serie, v.correlativo::float8, v.estado, v.vendedor_id AS "vendedorId",
  v.sesion_caja_id AS "sesionCajaId", v.ocurrida_en AS "ocurridaEn", v.total_centimos::float8 AS "totalCentimos",
  v.base_imponible_centimos::float8 AS "baseImponibleCentimos", v.igv_centimos::float8 AS "igvCentimos"`;
const ANULACION = `CASE WHEN a.venta_id IS NOT NULL THEN jsonb_build_object(
  'usuarioId', a.usuario_id, 'sesionCajaId', a.sesion_caja_id, 'motivo', a.motivo, 'ocurridaEn', a.ocurrida_en
) END AS anulacion`;

type Cabecera = ResumenVenta & Pick<Venta, "descuentoVenta" | "anulacion"> & { dni: string };
type DatosVenta = LiquidacionVenta & {
  id: string;
  vendedorId: string;
  sesionCajaId: string;
  dni: string;
  solicitudId?: string | undefined;
  ocurridaEn: Date;
};

function exigirFila<T>(fila: T | undefined): T {
  if (fila === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Venta no encontrada");
  return fila;
}

export async function buscarSolicitud(db: Consultable, vendedorId: string, solicitudId: string): Promise<string | undefined> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM ventas WHERE vendedor_id = $1 AND solicitud_id = $2", [vendedorId, solicitudId],
  );
  return rows[0]?.id;
}

async function insertarLineas(db: Consultable, ventaId: string, lineas: readonly LineaVenta[]): Promise<void> {
  const datos = lineas.map(({ descuento, ...linea }, indice) => ({
    ...linea, orden: indice + 1, reglaId: descuento?.reglaId, tipo: descuento?.tipo, valor: descuento?.valor,
    descuentoCentimos: descuento?.descuentoCentimos ?? 0,
  }));
  await db.query(
    `INSERT INTO lineas_venta (venta_id, orden, variante_id, nombre, sku, cantidad, precio_unitario_centimos,
        regla_id, regla_tipo, regla_valor, descuento_centimos)
     SELECT $1, orden, "varianteId", nombre, sku, cantidad, "precioUnitarioCentimos", "reglaId", tipo, valor, "descuentoCentimos"
       FROM jsonb_to_recordset($2::jsonb) AS l(orden integer, "varianteId" uuid, nombre text, sku text, cantidad integer,
         "precioUnitarioCentimos" integer, "reglaId" uuid, tipo text, valor integer, "descuentoCentimos" bigint)`,
    [ventaId, JSON.stringify(datos)],
  );
}

async function insertarPagos(db: Consultable, ventaId: string, pagos: readonly PagoVenta[]): Promise<void> {
  await db.query(
    `INSERT INTO pagos_venta (venta_id, orden, metodo, monto, recibido)
     SELECT $1, orden, metodo, monto, recibido
       FROM jsonb_to_recordset($2::jsonb) AS p(orden integer, metodo text, monto bigint, recibido bigint)`,
    [ventaId, JSON.stringify(pagos.map((pago, indice) => ({ ...pago, orden: indice + 1 })))],
  );
}

export async function insertar(db: Consultable, venta: DatosVenta): Promise<ResumenVenta> {
  const { id, dni, vendedorId, sesionCajaId, solicitudId, ocurridaEn, totalCentimos, descuentoVenta } = venta;
  const { rows } = await db.query<ResumenVenta>(
    `INSERT INTO ventas AS v (id, dni, vendedor_id, sesion_caja_id, solicitud_id,
      ocurrida_en, total_centimos, regla_id, regla_tipo, regla_valor, descuento_venta_centimos)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING ${RESUMEN}`,
    [id, dni, vendedorId, sesionCajaId, solicitudId ?? null, ocurridaEn, totalCentimos,
      descuentoVenta?.reglaId ?? null, descuentoVenta?.tipo ?? null, descuentoVenta?.valor ?? null,
      descuentoVenta?.descuentoCentimos ?? 0],
  );
  await insertarLineas(db, id, venta.lineas);
  await insertarPagos(db, id, venta.pagos);
  return exigirFila(rows[0]);
}

export async function bloquear(db: Consultable, id: string): Promise<ResumenVenta> {
  const { rows } = await db.query<ResumenVenta>(`SELECT ${RESUMEN} FROM ventas v WHERE v.id = $1 FOR UPDATE`, [id]);
  return exigirFila(rows[0]);
}

export async function insertarAnulacion(db: Consultable, id: string, datos: Anulacion): Promise<void> {
  await db.query(
    "INSERT INTO anulaciones_venta (venta_id, usuario_id, sesion_caja_id, motivo, ocurrida_en) VALUES ($1, $2, $3, $4, $5)",
    [id, datos.usuarioId, datos.sesionCajaId, datos.motivo, datos.ocurridaEn],
  );
  await db.query("UPDATE ventas SET estado = 'ANULADA' WHERE id = $1", [id]);
}

export async function cabecera(db: Consultable, id: string, vendedorId: string | null): Promise<Cabecera> {
  const { rows } = await db.query<Cabecera>(
    `SELECT ${RESUMEN}, v.dni, CASE WHEN v.regla_id IS NOT NULL THEN jsonb_build_object(
       'reglaId', v.regla_id, 'tipo', v.regla_tipo, 'valor', v.regla_valor, 'descuentoCentimos', v.descuento_venta_centimos
     ) END AS "descuentoVenta", ${ANULACION}
     FROM ventas v LEFT JOIN anulaciones_venta a ON a.venta_id = v.id
     WHERE v.id = $1 AND ($2::uuid IS NULL OR v.vendedor_id = $2)`,
    [id, vendedorId],
  );
  const fila = exigirFila(rows[0]);
  if (fila.anulacion !== null) fila.anulacion.ocurridaEn = new Date(fila.anulacion.ocurridaEn);
  return fila;
}

export async function lineas(db: Consultable, id: string): Promise<LineaVenta[]> {
  const { rows } = await db.query<LineaVenta>(
    `SELECT variante_id AS "varianteId", nombre, sku, cantidad, precio_unitario_centimos AS "precioUnitarioCentimos",
      importe_centimos::float8 AS "importeCentimos", CASE WHEN regla_id IS NOT NULL THEN jsonb_build_object(
        'reglaId', regla_id, 'tipo', regla_tipo, 'valor', regla_valor, 'descuentoCentimos', descuento_centimos
      ) END AS descuento
     FROM lineas_venta WHERE venta_id = $1 ORDER BY orden`,
    [id],
  );
  return rows;
}

export async function pagos(db: Consultable, id: string): Promise<PagoVenta[]> {
  const { rows } = await db.query<PagoVenta>(
    `SELECT metodo, monto::float8, recibido::float8, vuelto::float8 FROM pagos_venta WHERE venta_id = $1 ORDER BY orden`, [id],
  );
  return rows;
}

export interface ConsultaVentas {
  pagina: number;
  limite: number;
  dni?: string | undefined;
}

export async function listar(db: Consultable, vendedorId: string | null, { pagina, limite, dni }: ConsultaVentas) {
  const { rows } = await db.query<ResumenVenta & { anuladorId: string | null }>(
    `SELECT ${RESUMEN}, a.usuario_id AS "anuladorId" FROM ventas v LEFT JOIN anulaciones_venta a ON a.venta_id = v.id
      WHERE ($1::uuid IS NULL OR v.vendedor_id = $1) AND ($2::text IS NULL OR v.dni = $2)
      ORDER BY v.correlativo DESC LIMIT $3 OFFSET $4`,
    [vendedorId, dni ?? null, limite + 1, (pagina - 1) * limite],
  );
  return { datos: rows.slice(0, limite), pagina, limite, hayMas: rows.length > limite };
}
