import type pg from "pg";
import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import type { DatosReglaDescuento, ReglaDescuento } from "../dominio/descuento.ts";

const COLUMNAS = `id, objetivo, variante_id AS "varianteId", audiencia, dni, tipo, valor, desde, hasta, activa`;

export async function listar(db: Consultable, pagina: number, limite: number): Promise<ReglaDescuento[]> {
  const { rows } = await db.query<ReglaDescuento>(
    `SELECT ${COLUMNAS} FROM reglas_descuento ORDER BY id LIMIT $1 OFFSET $2`,
    [limite + 1, (pagina - 1) * limite],
  );
  return rows;
}

export async function buscar(db: Consultable, id: string, bloquear = false): Promise<ReglaDescuento> {
  const { rows } = await db.query<ReglaDescuento>(
    `SELECT ${COLUMNAS} FROM reglas_descuento WHERE id = $1 ${bloquear ? "FOR UPDATE" : ""}`,
    [id],
  );
  const regla = rows[0];
  if (regla === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Regla de descuento no encontrada");
  return regla;
}

export async function consultarAplicables(
  db: pg.PoolClient, variantes: readonly string[], dni: string, instante: Date,
): Promise<ReglaDescuento[]> {
  const { rows } = await db.query<ReglaDescuento>(
    `SELECT ${COLUMNAS} FROM reglas_descuento
      WHERE activa AND (objetivo = 'VENTA' OR variante_id = ANY($1::uuid[]))
        AND (audiencia = 'TODOS' OR dni = $2)
        AND (desde IS NULL OR desde <= $3)
        AND (hasta IS NULL OR hasta >= $3)`,
    [variantes, dni, instante],
  );
  return rows;
}

function valores({ objetivo, varianteId, audiencia, dni, tipo, valor, desde, hasta, activa }: DatosReglaDescuento) {
  return [objetivo, varianteId, audiencia, dni, tipo, valor, desde, hasta, activa];
}

function errorVariante(error: unknown): never {
  if (error instanceof Error && "code" in error && error.code === "23503" &&
      "constraint" in error && error.constraint === "reglas_descuento_variante_fk") {
    throw new ErrorDominio("NO_ENCONTRADO", "Variante no encontrada");
  }
  throw error;
}

export async function insertar(db: pg.PoolClient, datos: DatosReglaDescuento): Promise<ReglaDescuento> {
  const { rows } = await db.query<ReglaDescuento>(
    `INSERT INTO reglas_descuento (objetivo, variante_id, audiencia, dni, tipo, valor, desde, hasta, activa)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUMNAS}`,
    valores(datos),
  ).catch(errorVariante);
  const regla = rows[0];
  if (regla === undefined) throw new Error("No se devolvió la regla insertada");
  return regla;
}

export async function actualizar(db: pg.PoolClient, regla: ReglaDescuento): Promise<void> {
  await db.query(
    `UPDATE reglas_descuento
        SET objetivo = $1, variante_id = $2, audiencia = $3, dni = $4, tipo = $5, valor = $6, desde = $7,
            hasta = $8, activa = $9
      WHERE id = $10`,
    [...valores(regla), regla.id],
  ).catch(errorVariante);
}
