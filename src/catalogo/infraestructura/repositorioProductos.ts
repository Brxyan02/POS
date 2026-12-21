import type { Consultable } from "../../shared/base-datos/consultable.ts";
import type { DatosProducto, Producto, ProductoConVariantes } from "../dominio/catalogo.ts";
import type { ConsultaCatalogo } from "./paginacion.ts";

const PRODUCTO = `p.id, p.categoria_id AS "categoriaId", p.nombre, p.marca, p.descripcion, p.imagen, p.activo`;

export async function listarProductos(db: Consultable, consulta: ConsultaCatalogo): Promise<Producto[]> {
  const resultado = await db.query<Producto>(
    `SELECT ${PRODUCTO} FROM productos p
      WHERE ($2 OR p.activo)
        AND (strpos(lower(p.nombre), lower($1)) > 0 OR strpos(lower(p.marca), lower($1)) > 0 OR EXISTS (
          SELECT 1 FROM variantes v WHERE v.producto_id = p.id AND ($2 OR v.activo)
            AND (strpos(lower(v.sku), lower($1)) > 0 OR strpos(v.codigo_barras, $1) > 0)
        ))
      ORDER BY lower(p.nombre), p.id LIMIT $3 OFFSET $4`,
    [consulta.q, consulta.incluirInactivos, consulta.limite + 1, (consulta.pagina - 1) * consulta.limite],
  );
  return resultado.rows;
}

export async function buscarProducto(
  db: Consultable,
  id: string,
  incluirInactivos: boolean,
): Promise<ProductoConVariantes | undefined> {
  const resultado = await db.query<ProductoConVariantes>(
    `SELECT ${PRODUCTO}, COALESCE((
       SELECT jsonb_agg(jsonb_build_object(
         'id', v.id, 'productoId', v.producto_id, 'sku', v.sku, 'codigoBarras', v.codigo_barras,
         'atributos', v.atributos, 'precioCentimos', v.precio_centimos, 'activo', v.activo
       ) ORDER BY v.id)
       FROM variantes v WHERE v.producto_id = p.id AND ($2 OR v.activo)
     ), '[]'::jsonb) AS variantes
     FROM productos p WHERE p.id = $1 AND ($2 OR p.activo)`,
    [id, incluirInactivos],
  );
  return resultado.rows[0];
}

export async function bloquearProducto(db: Consultable, id: string): Promise<Producto | undefined> {
  const resultado = await db.query<Producto>(`SELECT ${PRODUCTO} FROM productos p WHERE id = $1 FOR UPDATE`, [id]);
  return resultado.rows[0];
}

export async function insertarProducto(db: Consultable, datos: DatosProducto): Promise<Producto> {
  const resultado = await db.query<Producto>(
    `INSERT INTO productos AS p (categoria_id, nombre, marca, descripcion, imagen)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${PRODUCTO}`,
    [datos.categoriaId, datos.nombre, datos.marca, datos.descripcion, datos.imagen],
  );
  const producto = resultado.rows[0];
  if (producto === undefined) throw new Error("No se devolvió el producto insertado");
  return producto;
}

export async function actualizarProducto(db: Consultable, producto: Producto): Promise<void> {
  await db.query(
    `UPDATE productos SET categoria_id = $2, nombre = $3, marca = $4, descripcion = $5, imagen = $6, activo = $7
      WHERE id = $1`,
    [producto.id, producto.categoriaId, producto.nombre, producto.marca, producto.descripcion, producto.imagen, producto.activo],
  );
}
