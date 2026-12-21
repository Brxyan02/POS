import type pg from "pg";
import { registrarEvento } from "../../auditoria/index.ts";
import { esAdminActivoBloqueando, type Usuario } from "../../identidad/index.ts";
import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { conTransaccion } from "../../shared/base-datos/transaccion.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import type { DatosProducto, DatosVariante, Producto, ProductoConVariantes, Variante } from "../dominio/catalogo.ts";
import * as categorias from "../infraestructura/repositorioCategorias.ts";
import * as productos from "../infraestructura/repositorioProductos.ts";
import * as variantes from "../infraestructura/repositorioVariantes.ts";

function estadoProducto({ nombre, marca, categoriaId, activo }: Producto) {
  return { nombre, marca, categoriaId, activo };
}

function cambiaronAtributos(anteriores: DatosVariante["atributos"], nuevos: DatosVariante["atributos"]): boolean {
  const entradas = Object.entries(anteriores);
  const mapa = new Map(Object.entries(nuevos));
  return entradas.length !== mapa.size || entradas.some(([clave, valor]) => mapa.get(clave) !== valor);
}

export function crearServicioCatalogo(pool: Consultable) {
  function escribir<T>(actor: Usuario, operacion: (db: pg.PoolClient) => Promise<T>): Promise<T> {
    return conTransaccion(pool, async (db) => {
      if (!(await esAdminActivoBloqueando(db, actor.id))) throw new ErrorDominio("PROHIBIDO", "Se requiere rol ADMIN");
      return operacion(db);
    });
  }

  async function exigirCategoria(db: pg.PoolClient, id: string): Promise<void> {
    if (await categorias.buscarCategoria(db, id) === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Categoría no encontrada");
  }

  async function crearVariante(db: pg.PoolClient, actor: Usuario, productoId: string, datos: DatosVariante): Promise<Variante> {
    const variante = await variantes.insertarVariante(db, productoId, datos);
    await registrarEvento(db, {
      usuarioId: actor.id, accion: "VARIANTE_CREADA", entidad: "variante", entidadId: variante.id,
      nuevo: { productoId, sku: variante.sku, precioCentimos: variante.precioCentimos, activo: variante.activo },
    });
    return variante;
  }

  return {
    crearCategoria(actor: Usuario, nombre: string) {
      return escribir(actor, async (db) => {
        const categoria = await categorias.insertarCategoria(db, nombre);
        await registrarEvento(db, {
          usuarioId: actor.id, accion: "CATEGORIA_CREADA", entidad: "categoria", entidadId: categoria.id,
          nuevo: { nombre: categoria.nombre },
        });
        return categoria;
      });
    },

    cambiarCategoria(actor: Usuario, id: string, nombre: string) {
      return escribir(actor, async (db) => {
        const actual = await categorias.bloquearCategoria(db, id);
        if (actual === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Categoría no encontrada");
        if (actual.nombre === nombre) return actual;
        const nueva = { id, nombre };
        await categorias.actualizarCategoria(db, nueva);
        await registrarEvento(db, {
          usuarioId: actor.id, accion: "CATEGORIA_MODIFICADA", entidad: "categoria", entidadId: id,
          anterior: { nombre: actual.nombre }, nuevo: { nombre },
        });
        return nueva;
      });
    },

    crearProducto(actor: Usuario, datos: DatosProducto, iniciales: readonly DatosVariante[]): Promise<ProductoConVariantes> {
      if (iniciales.length === 0) throw new ErrorDominio("INVALIDO", "El producto necesita al menos una variante");
      return escribir(actor, async (db) => {
        await exigirCategoria(db, datos.categoriaId);
        const producto = await productos.insertarProducto(db, datos);
        await registrarEvento(db, {
          usuarioId: actor.id, accion: "PRODUCTO_CREADO", entidad: "producto", entidadId: producto.id,
          nuevo: estadoProducto(producto),
        });
        const creadas: Variante[] = [];
        for (const inicial of iniciales) creadas.push(await crearVariante(db, actor, producto.id, inicial));
        return { ...producto, variantes: creadas };
      });
    },

    cambiarProducto(actor: Usuario, id: string, cambios: Partial<Omit<Producto, "id">>) {
      return escribir(actor, async (db) => {
        const anterior = await productos.bloquearProducto(db, id);
        if (anterior === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Producto no encontrado");
        const nuevo = { ...anterior, ...cambios };
        if (anterior.categoriaId !== nuevo.categoriaId) await exigirCategoria(db, nuevo.categoriaId);
        if (Object.entries(cambios).every(([clave, valor]) => anterior[clave as keyof Producto] === valor)) return anterior;
        await productos.actualizarProducto(db, nuevo);
        const accion = anterior.activo === nuevo.activo ? "PRODUCTO_MODIFICADO"
          : nuevo.activo ? "PRODUCTO_REACTIVADO" : "PRODUCTO_DESACTIVADO";
        await registrarEvento(db, {
          usuarioId: actor.id, accion, entidad: "producto", entidadId: id,
          anterior: estadoProducto(anterior),
          nuevo: { ...estadoProducto(nuevo), cambioImagen: anterior.imagen !== nuevo.imagen, cambioDescripcion: anterior.descripcion !== nuevo.descripcion },
        });
        return nuevo;
      });
    },

    agregarVariante(actor: Usuario, productoId: string, datos: DatosVariante) {
      return escribir(actor, async (db) => {
        if (await productos.bloquearProducto(db, productoId) === undefined) {
          throw new ErrorDominio("NO_ENCONTRADO", "Producto no encontrado");
        }
        return crearVariante(db, actor, productoId, datos);
      });
    },

    cambiarVariante(actor: Usuario, id: string, cambios: Partial<DatosVariante & Pick<Variante, "activo">>) {
      return escribir(actor, async (db) => {
        const anterior = await variantes.bloquearVariante(db, id);
        if (anterior === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Variante no encontrada");
        const nuevo = { ...anterior, ...cambios };
        const cambiaPrecio = anterior.precioCentimos !== nuevo.precioCentimos;
        const cambiaEstado = anterior.activo !== nuevo.activo;
        const cambiaAtributos = cambiaronAtributos(anterior.atributos, nuevo.atributos);
        const cambiaImagen = anterior.imagen !== nuevo.imagen;
        if (!cambiaPrecio && !cambiaEstado && !cambiaAtributos && !cambiaImagen) return anterior;
        await variantes.actualizarVariante(db, nuevo);
        const evento = { usuarioId: actor.id, entidad: "variante", entidadId: id };
        if (cambiaPrecio) {
          await registrarEvento(db, {
            ...evento, accion: "VARIANTE_PRECIO_CAMBIADO",
            anterior: { precioCentimos: anterior.precioCentimos }, nuevo: { precioCentimos: nuevo.precioCentimos },
          });
        }
        if (cambiaEstado) {
          await registrarEvento(db, {
            ...evento, accion: nuevo.activo ? "VARIANTE_REACTIVADA" : "VARIANTE_DESACTIVADA",
            anterior: { activo: anterior.activo }, nuevo: { activo: nuevo.activo },
          });
        }
        if (cambiaAtributos || cambiaImagen) {
          await registrarEvento(db, {
            ...evento, accion: "VARIANTE_MODIFICADA",
            anterior: { atributos: anterior.atributos }, nuevo: { atributos: nuevo.atributos, cambioImagen: cambiaImagen },
          });
        }
        return nuevo;
      });
    },
  };
}
