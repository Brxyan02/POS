import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import type { Categoria } from "../dominio/catalogo.ts";
import type { ConsultaPagina } from "./paginacion.ts";

export async function listarCategorias(db: Consultable, consulta: ConsultaPagina): Promise<Categoria[]> {
  const resultado = await db.query<Categoria>(
    `SELECT id, nombre FROM categorias WHERE strpos(lower(nombre), lower($1)) > 0
     ORDER BY nombre, id LIMIT $2 OFFSET $3`,
    [consulta.q, consulta.limite + 1, (consulta.pagina - 1) * consulta.limite],
  );
  return resultado.rows;
}

export async function buscarCategoria(db: Consultable, id: string): Promise<Categoria | undefined> {
  const resultado = await db.query<Categoria>("SELECT id, nombre FROM categorias WHERE id = $1", [id]);
  return resultado.rows[0];
}

export async function bloquearCategoria(db: Consultable, id: string): Promise<Categoria | undefined> {
  const resultado = await db.query<Categoria>("SELECT id, nombre FROM categorias WHERE id = $1 FOR UPDATE", [id]);
  return resultado.rows[0];
}

export async function insertarCategoria(db: Consultable, nombre: string): Promise<Categoria> {
  const resultado = await db.query<Categoria>(
    "INSERT INTO categorias (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING RETURNING id, nombre",
    [nombre],
  );
  const categoria = resultado.rows[0];
  if (categoria === undefined) throw new ErrorDominio("CONFLICTO", "El nombre de categoría ya existe");
  return categoria;
}

export async function actualizarCategoria(db: Consultable, categoria: Categoria): Promise<void> {
  try {
    await db.query("UPDATE categorias SET nombre = $2 WHERE id = $1", [categoria.id, categoria.nombre]);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "23505") {
      throw new ErrorDominio("CONFLICTO", "El nombre de categoría ya existe");
    }
    throw error;
  }
}
