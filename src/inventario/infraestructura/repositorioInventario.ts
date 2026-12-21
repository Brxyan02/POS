import type pg from "pg";
import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import type { LineaStockVenta, MovimientoStock, StockVariante } from "../dominio/inventario.ts";

const STOCK = 'id AS "varianteId", sku, stock_actual AS "stockActual", stock_minimo AS "stockMinimo"';
const MOVIMIENTO = `id, variante_id AS "varianteId", tipo, cantidad, motivo, usuario_id AS "usuarioId",
                    ocurrido_en AS "ocurridoEn", venta_id AS "ventaId"`;

export interface Pagina {
  pagina: number;
  limite: number;
}

export async function listarStock(
  db: Consultable, { bajo, incluirInactivos, pagina, limite }: Pagina & { bajo: boolean; incluirInactivos: boolean },
): Promise<StockVariante[]> {
  const resultado = await db.query<StockVariante>(
    `SELECT ${STOCK} FROM variantes v WHERE (NOT $1 OR stock_actual <= stock_minimo)
       AND ($2 OR (v.activo AND EXISTS (SELECT 1 FROM productos p WHERE p.id = v.producto_id AND p.activo)))
     ORDER BY id LIMIT $3 OFFSET $4`,
    [bajo, incluirInactivos, limite + 1, (pagina - 1) * limite],
  );
  return resultado.rows;
}

export async function listarMovimientos(db: Consultable, id: string, { pagina, limite }: Pagina): Promise<MovimientoStock[]> {
  const existe = await db.query("SELECT 1 FROM variantes WHERE id = $1", [id]);
  if (existe.rowCount === 0) throw new ErrorDominio("NO_ENCONTRADO", "Variante no encontrada");
  const resultado = await db.query<MovimientoStock>(
    `SELECT ${MOVIMIENTO} FROM movimientos_stock WHERE variante_id = $1
     ORDER BY ocurrido_en DESC, id DESC LIMIT $2 OFFSET $3`,
    [id, limite + 1, (pagina - 1) * limite],
  );
  return resultado.rows;
}

export async function bloquearStock(db: pg.PoolClient, ids: readonly string[]): Promise<StockVariante[]> {
  const resultado = await db.query<StockVariante>(
    `SELECT ${STOCK} FROM variantes WHERE id = ANY($1::uuid[]) ORDER BY id FOR NO KEY UPDATE`,
    [ids],
  );
  if (resultado.rows.length !== ids.length) throw new ErrorDominio("NO_ENCONTRADO", "Variante no encontrada");
  return resultado.rows;
}

export async function insertarMovimiento(
  db: pg.PoolClient,
  datos: Omit<MovimientoStock, "id" | "ocurridoEn">,
): Promise<MovimientoStock> {
  const { varianteId, tipo, cantidad, motivo, usuarioId, ventaId } = datos;
  const resultado = await db.query<MovimientoStock>(
    `INSERT INTO movimientos_stock (variante_id, tipo, cantidad, motivo, usuario_id, venta_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${MOVIMIENTO}`,
    [varianteId, tipo, cantidad, motivo, usuarioId, ventaId],
  );
  const movimiento = resultado.rows[0];
  if (movimiento === undefined) throw new Error("No se devolvió el movimiento de stock");
  return movimiento;
}

export async function cambiarMinimo(db: pg.PoolClient, varianteId: string, stockMinimo: number): Promise<void> {
  await db.query("UPDATE variantes SET stock_minimo = $2 WHERE id = $1", [varianteId, stockMinimo]);
}

export async function obtenerLineasVendidas(db: pg.PoolClient, ventaId: string): Promise<LineaStockVenta[]> {
  const resultado = await db.query<LineaStockVenta>(
    `SELECT variante_id AS "varianteId", -cantidad AS cantidad FROM movimientos_stock
     WHERE venta_id = $1 AND tipo = 'VENTA' ORDER BY variante_id`,
    [ventaId],
  );
  return resultado.rows;
}

export async function bloquearMovimientosVenta(db: pg.PoolClient, ventaId: string): Promise<void> {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('inventario:venta:' || $1::uuid::text, 0))", [ventaId]);
}

export async function existeMovimientoVenta(
  db: pg.PoolClient, ventaId: string, tipo: "VENTA" | "ANULACION",
): Promise<boolean> {
  const resultado = await db.query("SELECT 1 FROM movimientos_stock WHERE venta_id = $1 AND tipo = $2 LIMIT 1", [ventaId, tipo]);
  return resultado.rowCount === 1;
}
