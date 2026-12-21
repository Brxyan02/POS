import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { z } from "zod";
import { exigirAdmin, type Autenticar } from "../../identidad/index.ts";
import { crearServicioInventario } from "../aplicacion/inventario.ts";
import { MAX_STOCK } from "../dominio/inventario.ts";
import { listarMovimientos, listarStock, type Pagina } from "./repositorioInventario.ts";

const RUTA = "/api/inventario";
const parametros = z.object({ id: z.uuid().transform((valor) => valor.toLowerCase()) });
const motivo = z.string().trim().min(1).max(240).refine((valor) => !valor.includes("\0"));
const entero = z.number().int().max(MAX_STOCK);
const ingreso = z.strictObject({ cantidad: entero.min(1), motivo });
const ajuste = z.strictObject({ cantidad: entero.min(-MAX_STOCK).refine((valor) => valor !== 0), motivo });
const minimo = z.strictObject({ stockMinimo: entero.min(0) });
const enteroConsulta = (maximo: number) => z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(1).max(maximo));
const consultaPagina = z.strictObject({
  pagina: enteroConsulta(100_000).default(1),
  limite: enteroConsulta(100).default(20),
});

function paginar<T>(filas: T[], { pagina, limite }: Pagina) {
  return { datos: filas.slice(0, limite), pagina, limite, hayMas: filas.length > limite };
}

export function registrarRutasInventario(
  app: FastifyInstance, { pool, autenticar }: { pool: pg.Pool; autenticar: Autenticar },
): void {
  const servicio = crearServicioInventario(pool);

  async function autenticarAdmin(peticion: FastifyRequest) {
    const { usuario } = await autenticar(peticion);
    exigirAdmin(usuario);
    return usuario;
  }

  for (const [ruta, bajo] of [[RUTA, false], [`${RUTA}/stock-bajo`, true]] as const) {
    app.get(ruta, async (peticion) => {
      const { usuario } = await autenticar(peticion);
      const consulta = consultaPagina.parse(peticion.query);
      return paginar(await listarStock(pool, { ...consulta, bajo, incluirInactivos: usuario.rol === "ADMIN" }), consulta);
    });
  }

  app.get(`${RUTA}/:id/movimientos`, async (peticion) => {
    await autenticarAdmin(peticion);
    const { id } = parametros.parse(peticion.params);
    const consulta = consultaPagina.parse(peticion.query);
    return paginar(await listarMovimientos(pool, id, consulta), consulta);
  });

  for (const [recurso, tipo, esquema] of [["ingresos", "INGRESO", ingreso], ["ajustes", "AJUSTE", ajuste]] as const) {
    app.post(`${RUTA}/:id/${recurso}`, async (peticion, respuesta) => {
      const usuario = await autenticarAdmin(peticion);
      const { id } = parametros.parse(peticion.params);
      const datos = esquema.parse(peticion.body);
      const movimiento = await servicio.mover({ ...datos, usuarioId: usuario.id, varianteId: id, tipo });
      return respuesta.status(201).send(movimiento);
    });
  }

  app.patch(`${RUTA}/:id/minimo`, async (peticion) => {
    const usuario = await autenticarAdmin(peticion);
    const { id } = parametros.parse(peticion.params);
    const { stockMinimo } = minimo.parse(peticion.body);
    return servicio.fijarMinimo(usuario.id, id, stockMinimo);
  });
}
