import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { exigirAdmin, type Autenticar } from "../../identidad/index.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import { crearServicioCatalogo } from "../aplicacion/catalogo.ts";
import {
  consultaCatalogo, consultaDetalle, consultaPagina, cuerpoCambiosProducto, cuerpoCambiosVariante,
  cuerpoCategoria, cuerpoProducto, cuerpoVariante, parametrosId,
} from "./esquemas.ts";
import { registrarRutasImagenes } from "./imagenes.ts";
import { paginar } from "./paginacion.ts";
import { buscarCategoria, listarCategorias } from "./repositorioCategorias.ts";
import { buscarProducto, listarProductos } from "./repositorioProductos.ts";
import { buscarVariante, listarVariantes } from "./repositorioVariantes.ts";

function exigirExistente<T>(fila: T | undefined, mensaje: string): T {
  if (fila === undefined) throw new ErrorDominio("NO_ENCONTRADO", mensaje);
  return fila;
}

export function registrarRutasCatalogo(
  app: FastifyInstance,
  { pool, autenticar }: { pool: pg.Pool; autenticar: Autenticar },
): void {
  const servicio = crearServicioCatalogo(pool);
  registrarRutasImagenes(app, { pool, autenticar });

  async function autenticarAdmin(peticion: FastifyRequest) {
    const { usuario } = await autenticar(peticion);
    exigirAdmin(usuario);
    return usuario;
  }

  async function leerConsulta(peticion: FastifyRequest) {
    const { usuario } = await autenticar(peticion);
    const consulta = consultaCatalogo.parse(peticion.query);
    if (consulta.incluirInactivos) exigirAdmin(usuario);
    return consulta;
  }

  async function leerDetalle(peticion: FastifyRequest) {
    const { usuario } = await autenticar(peticion);
    const { id } = parametrosId.parse(peticion.params);
    const { incluirInactivos } = consultaDetalle.parse(peticion.query);
    if (incluirInactivos) exigirAdmin(usuario);
    return { id, incluirInactivos };
  }

  app.get("/api/categorias", async (peticion) => {
    await autenticar(peticion);
    const consulta = consultaPagina.parse(peticion.query);
    return paginar(await listarCategorias(pool, consulta), consulta);
  });

  app.get("/api/categorias/:id", async (peticion) => {
    await autenticar(peticion);
    const { id } = parametrosId.parse(peticion.params);
    return exigirExistente(await buscarCategoria(pool, id), "Categoría no encontrada");
  });

  app.post("/api/categorias", async (peticion, respuesta) => {
    const actor = await autenticarAdmin(peticion);
    const { nombre } = cuerpoCategoria.parse(peticion.body);
    const categoria = await servicio.crearCategoria(actor, nombre);
    return respuesta.status(201).header("location", `/api/categorias/${categoria.id}`).send(categoria);
  });

  app.patch("/api/categorias/:id", async (peticion) => {
    const actor = await autenticarAdmin(peticion);
    const { id } = parametrosId.parse(peticion.params);
    const { nombre } = cuerpoCategoria.parse(peticion.body);
    return servicio.cambiarCategoria(actor, id, nombre);
  });

  app.get("/api/productos", async (peticion) => {
    const consulta = await leerConsulta(peticion);
    return paginar(await listarProductos(pool, consulta), consulta);
  });

  app.get("/api/productos/:id", async (peticion) => {
    const { id, incluirInactivos } = await leerDetalle(peticion);
    return exigirExistente(await buscarProducto(pool, id, incluirInactivos), "Producto no encontrado");
  });

  app.post("/api/productos", async (peticion, respuesta) => {
    const actor = await autenticarAdmin(peticion);
    const { variantes, ...datos } = cuerpoProducto.parse(peticion.body);
    const producto = await servicio.crearProducto(actor, datos, variantes);
    return respuesta.status(201).header("location", `/api/productos/${producto.id}`).send(producto);
  });

  app.patch("/api/productos/:id", async (peticion) => {
    const actor = await autenticarAdmin(peticion);
    const { id } = parametrosId.parse(peticion.params);
    return servicio.cambiarProducto(actor, id, cuerpoCambiosProducto.parse(peticion.body));
  });

  app.get("/api/variantes", async (peticion) => {
    const consulta = await leerConsulta(peticion);
    return paginar(await listarVariantes(pool, consulta), consulta);
  });

  app.get("/api/variantes/:id", async (peticion) => {
    const { id, incluirInactivos } = await leerDetalle(peticion);
    return exigirExistente(await buscarVariante(pool, id, incluirInactivos), "Variante no encontrada");
  });

  app.post("/api/variantes", async (peticion, respuesta) => {
    const actor = await autenticarAdmin(peticion);
    const { productoId, ...datos } = cuerpoVariante.parse(peticion.body);
    const variante = await servicio.agregarVariante(actor, productoId, datos);
    return respuesta.status(201).header("location", `/api/variantes/${variante.id}`).send(variante);
  });

  app.patch("/api/variantes/:id", async (peticion) => {
    const actor = await autenticarAdmin(peticion);
    const { id } = parametrosId.parse(peticion.params);
    return servicio.cambiarVariante(actor, id, cuerpoCambiosVariante.parse(peticion.body));
  });
}
