import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import type { DatosMovimientoCaja, MovimientoCaja, SesionCaja, TotalesPagoCaja } from "../dominio/caja.ts";

type CamposMonto = "montoInicial" | "efectivoEsperado" | "totalTarjeta" | "totalYape" | "efectivoContado" | "diferencia";
type FilaSesion = Omit<SesionCaja, CamposMonto> & {
  montoInicial: string;
  efectivoEsperado: string;
  totalTarjeta: string;
  totalYape: string;
  efectivoContado: string | null;
  diferencia: string | null;
};
type FilaMovimiento = Omit<MovimientoCaja, "monto"> & { monto: string };

const COLUMNAS_SESION = `id, usuario_id AS "usuarioId", estado, monto_inicial AS "montoInicial",
  abierta_en AS "abiertaEn", cerrada_en AS "cerradaEn", efectivo_contado AS "efectivoContado",
  efectivo_esperado AS "efectivoEsperado", diferencia, total_tarjeta AS "totalTarjeta", total_yape AS "totalYape"`;
const COLUMNAS_MOVIMIENTO = `id, sesion_caja_id AS "sesionCajaId", tipo, monto, motivo,
  ocurrido_en AS "ocurridoEn", venta_id AS "ventaId"`;

function aSesion(fila: FilaSesion): SesionCaja {
  return {
    ...fila,
    montoInicial: Number(fila.montoInicial),
    efectivoEsperado: Number(fila.efectivoEsperado),
    totalTarjeta: Number(fila.totalTarjeta),
    totalYape: Number(fila.totalYape),
    efectivoContado: fila.efectivoContado === null ? null : Number(fila.efectivoContado),
    diferencia: fila.diferencia === null ? null : Number(fila.diferencia),
  };
}

function aMovimiento(fila: FilaMovimiento): MovimientoCaja {
  return { ...fila, monto: Number(fila.monto) };
}

export async function buscar(db: Consultable, id: string, usuarioId: string | null): Promise<SesionCaja> {
  const resultado = await db.query<FilaSesion>(
    `SELECT ${COLUMNAS_SESION} FROM sesiones_caja WHERE id = $1 AND ($2::uuid IS NULL OR usuario_id = $2)`,
    [id, usuarioId],
  );
  const fila = resultado.rows[0];
  if (fila === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Sesión de caja no encontrada");
  return aSesion(fila);
}

export async function listar(db: Consultable, usuarioId: string | null): Promise<SesionCaja[]> {
  const resultado = await db.query<FilaSesion>(
    `SELECT ${COLUMNAS_SESION} FROM sesiones_caja WHERE ($1::uuid IS NULL OR usuario_id = $1)
     ORDER BY abierta_en DESC, id DESC`,
    [usuarioId],
  );
  return resultado.rows.map(aSesion);
}

export async function insertar(db: Consultable, usuarioId: string, montoInicial: number, instante?: Date): Promise<string> {
  const resultado = await db.query<{ id: string }>(
    `INSERT INTO sesiones_caja (usuario_id, monto_inicial, efectivo_esperado, abierta_en)
     VALUES ($1, $2, $2, COALESCE($3, clock_timestamp()))
     ON CONFLICT (usuario_id) WHERE estado = 'ABIERTA' DO NOTHING RETURNING id`,
    [usuarioId, montoInicial, instante],
  );
  const fila = resultado.rows[0];
  if (fila === undefined) throw new ErrorDominio("CONFLICTO", "Ya tienes una sesión de caja abierta");
  return fila.id;
}

export async function bloquearAbierta(db: Consultable, usuarioId: string): Promise<string> {
  const resultado = await db.query<{ id: string }>(
    "SELECT id FROM sesiones_caja WHERE usuario_id = $1 AND estado = 'ABIERTA' FOR NO KEY UPDATE",
    [usuarioId],
  );
  const fila = resultado.rows[0];
  if (fila === undefined) throw new ErrorDominio("CONFLICTO", "Se requiere una sesión de caja abierta");
  return fila.id;
}

export async function bloquearSesion(db: Consultable, id: string, usuarioId: string | null): Promise<void> {
  const resultado = await db.query<Pick<SesionCaja, "estado">>(
    "SELECT estado FROM sesiones_caja WHERE id = $1 AND ($2::uuid IS NULL OR usuario_id = $2) FOR NO KEY UPDATE",
    [id, usuarioId],
  );
  const fila = resultado.rows[0];
  if (fila === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Sesión de caja no encontrada");
  if (fila.estado !== "ABIERTA") throw new ErrorDominio("CONFLICTO", "La sesión de caja está cerrada");
}

export async function cerrar(
  db: Consultable,
  id: string,
  efectivoContado: number,
  instante?: Date,
): Promise<void> {
  await db.query(
    "UPDATE sesiones_caja SET estado = 'CERRADA', cerrada_en = COALESCE($3, clock_timestamp()), efectivo_contado = $2 WHERE id = $1",
    [id, efectivoContado, instante],
  );
}

export async function listarMovimientos(db: Consultable, sesionCajaId: string): Promise<MovimientoCaja[]> {
  const resultado = await db.query<FilaMovimiento>(
    `SELECT ${COLUMNAS_MOVIMIENTO} FROM movimientos_caja WHERE sesion_caja_id = $1 ORDER BY ocurrido_en, id`,
    [sesionCajaId],
  );
  return resultado.rows.map(aMovimiento);
}

export async function insertarMovimiento(
  db: Consultable,
  sesionCajaId: string,
  { tipo, monto, motivo }: DatosMovimientoCaja,
  ventaId: string | null = null,
): Promise<MovimientoCaja> {
  const resultado = await db.query<FilaMovimiento>(
    `INSERT INTO movimientos_caja (sesion_caja_id, tipo, monto, motivo, venta_id) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (venta_id) DO NOTHING RETURNING ${COLUMNAS_MOVIMIENTO}`,
    [sesionCajaId, tipo, monto, motivo, ventaId],
  );
  const fila = resultado.rows[0];
  if (fila === undefined) throw new ErrorDominio("CONFLICTO", "El reembolso de caja ya está registrado");
  return aMovimiento(fila);
}

export async function insertarPagos(
  db: Consultable,
  sesionCajaId: string,
  ventaId: string,
  totales: TotalesPagoCaja,
): Promise<void> {
  const resultado = await db.query(
    `INSERT INTO pagos_venta_caja (sesion_caja_id, venta_id, efectivo, tarjeta, yape) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (venta_id) DO NOTHING`,
    [sesionCajaId, ventaId, totales.EFECTIVO, totales.TARJETA, totales.YAPE],
  );
  if (resultado.rowCount === 0) throw new ErrorDominio("CONFLICTO", "Los pagos de la venta ya están registrados");
}

export async function obtenerEfectivoDeVenta(db: Consultable, ventaId: string): Promise<number> {
  const resultado = await db.query<{ efectivo: string }>(
    "SELECT efectivo FROM pagos_venta_caja WHERE venta_id = $1",
    [ventaId],
  );
  const fila = resultado.rows[0];
  if (fila === undefined) throw new ErrorDominio("NO_ENCONTRADO", "No se halló el registro de pagos en caja");
  return Number(fila.efectivo);
}
