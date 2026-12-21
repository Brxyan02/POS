import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { Autenticar } from "../../identidad/index.ts";
import { crearServicioCaja } from "../aplicacion/caja.ts";
import { TIPOS_MOVIMIENTO } from "../dominio/caja.ts";

const centimos = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const apertura = z.strictObject({ montoInicial: centimos });
const motivo = z.string().trim().min(1).max(240).refine((valor) => !valor.includes("\0"));
const cierre = z.strictObject({ efectivoContado: centimos, motivo: motivo.optional() });
const movimiento = z.strictObject({
  tipo: z.enum(TIPOS_MOVIMIENTO),
  monto: centimos.min(1),
  motivo,
});
const parametrosId = z.object({ id: z.uuid() });
const RUTA = "/api/caja/sesiones";

export function registrarRutasCaja(
  app: FastifyInstance,
  { pool, autenticar }: { pool: pg.Pool; autenticar: Autenticar },
): void {
  const caja = crearServicioCaja(pool);

  app.get(RUTA, async (peticion) => {
    const { usuario } = await autenticar(peticion);
    return caja.listar(usuario);
  });

  app.post(RUTA, async (peticion, respuesta) => {
    const { usuario } = await autenticar(peticion);
    const { montoInicial } = apertura.parse(peticion.body);
    const sesion = await caja.abrir(usuario.id, montoInicial);
    return respuesta.header("location", `${RUTA}/${sesion.id}`).status(201).send(sesion);
  });

  app.get(`${RUTA}/:id`, async (peticion) => {
    const { usuario } = await autenticar(peticion);
    const { id } = parametrosId.parse(peticion.params);
    return caja.consultar(usuario, id);
  });

  app.get(`${RUTA}/:id/movimientos`, async (peticion) => {
    const { usuario } = await autenticar(peticion);
    const { id } = parametrosId.parse(peticion.params);
    return caja.listarMovimientos(usuario, id);
  });

  app.post(`${RUTA}/:id/movimientos`, async (peticion, respuesta) => {
    const { usuario } = await autenticar(peticion);
    const { id } = parametrosId.parse(peticion.params);
    const creado = await caja.mover(usuario.id, id, movimiento.parse(peticion.body));
    return respuesta.status(201).send(creado);
  });

  app.post(`${RUTA}/:id/cierre`, async (peticion) => {
    const { usuario } = await autenticar(peticion);
    const { id } = parametrosId.parse(peticion.params);
    const { efectivoContado, motivo } = cierre.parse(peticion.body);
    return caja.cerrar(usuario, id, efectivoContado, motivo);
  });
}
