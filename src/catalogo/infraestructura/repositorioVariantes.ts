import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { generarCodigos, type DatosVariante, type Variante, type VarianteCatalogo } from "../dominio/catalogo.ts";
import type { ConsultaCatalogo } from "./paginacion.ts";

const VARIANTE = `v.id, v.producto_id AS "productoId", v.sku, v.codigo_barras AS "codigoBarras", v.atributos,
                  v.precio_centimos AS "precioCentimos", v.imagen`;
const TABLAS = "variantes v JOIN productos p ON p.id = v.producto_id";

export async function listarVariantes(db: Consultable, consulta: ConsultaCatalogo): Promise<VarianteCatalogo[]> {
  const resultado = await db.query<VarianteCatalogo>(
    `SELECT ${VARIANTE}, p.nombre AS "productoNombre", v.activo FROM ${TABLAS}
      WHERE ($2 OR (p.activo AND v.activo))
        AND (strpos(lower(p.nombre), lower($1)) > 0 OR strpos(lower(p.marca), lower($1)) > 0
          OR strpos(lower(v.sku), lower($1)) > 0 OR strpos(v.codigo_barras, $1) > 0)
      ORDER BY lower(p.nombre), v.id LIMIT $3 OFFSET $4`,
    [consulta.q, consulta.incluirInactivos, consulta.limite + 1, (consulta.pagina - 1) * consulta.limite],
  );
  return resultado.rows;
}

export async function buscarVariante(
  db: Consultable,
  id: string,
  incluirInactivos: boolean,
): Promise<VarianteCatalogo | undefined> {
  const resultado = await db.query<VarianteCatalogo>(
    `SELECT ${VARIANTE}, p.nombre AS "productoNombre", v.activo FROM ${TABLAS}
      WHERE v.id = $1 AND ($2 OR (p.activo AND v.activo))`,
    [id, incluirInactivos],
  );
  return resultado.rows[0];
}

export async function obtenerVariantes(db: Consultable, ids: readonly string[]): Promise<VarianteCatalogo[]> {
  if (ids.length === 0) return [];
  const resultado = await db.query<VarianteCatalogo>(
    `SELECT ${VARIANTE}, p.nombre AS "productoNombre", (v.activo AND p.activo) AS activo FROM ${TABLAS}
      WHERE v.id = ANY($1::uuid[]) ORDER BY v.id`,
    [ids],
  );
  return resultado.rows;
}

export async function bloquearVariantesParaVenta(db: Consultable, ids: readonly string[]): Promise<VarianteCatalogo[]> {
  const resultado = await db.query<VarianteCatalogo>(
    `SELECT ${VARIANTE}, p.nombre AS "productoNombre", (v.activo AND p.activo) AS activo FROM ${TABLAS}
      WHERE v.id = ANY($1::uuid[]) ORDER BY v.id FOR NO KEY UPDATE OF v FOR SHARE OF p`,
    [ids],
  );
  return resultado.rows;
}

export async function bloquearVariante(db: Consultable, id: string): Promise<Variante | undefined> {
  const resultado = await db.query<Variante>(
    `SELECT ${VARIANTE}, v.activo FROM variantes v WHERE v.id = $1 FOR UPDATE`,
    [id],
  );
  return resultado.rows[0];
}

export async function insertarVariante(db: Consultable, productoId: string, datos: DatosVariante): Promise<Variante> {
  const secuencia = await db.query<{ correlativo: string }>("SELECT nextval('variantes_correlativo')::text AS correlativo");
  const fila = secuencia.rows[0];
  if (fila === undefined) throw new Error("No se devolvió el correlativo de variante");
  const { sku, codigoBarras } = generarCodigos(fila.correlativo);
  const resultado = await db.query<Variante>(
    `INSERT INTO variantes AS v (producto_id, sku, codigo_barras, atributos, precio_centimos, imagen)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${VARIANTE}, v.activo`,
    [productoId, sku, codigoBarras, datos.atributos, datos.precioCentimos, datos.imagen ?? null],
  );
  const variante = resultado.rows[0];
  if (variante === undefined) throw new Error("No se devolvió la variante insertada");
  return variante;
}

export async function actualizarVariante(db: Consultable, variante: Variante): Promise<void> {
  await db.query("UPDATE variantes SET atributos = $2, precio_centimos = $3, activo = $4, imagen = $5 WHERE id = $1", [
    variante.id, variante.atributos, variante.precioCentimos, variante.activo, variante.imagen,
  ]);
}
