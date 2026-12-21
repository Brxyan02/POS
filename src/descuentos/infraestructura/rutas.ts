import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { z } from "zod";
import { exigirAdmin, type Autenticar } from "../../identidad/index.ts";
import { crearServicioDescuentos } from "../aplicacion/descuentos.ts";
import { AUDIENCIAS, OBJETIVOS, TIPOS, VALOR_MAXIMO } from "../dominio/descuento.ts";
import { buscar, listar } from "./repositorioDescuentos.ts";

const RUTA = "/api/descuentos";
const parametrosId = z.object({ id: z.uuid().transform((valor) => valor.toLowerCase()) });
const enteroConsulta = (maximo: number) => z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(1).max(maximo));
const consulta = z.strictObject({ pagina: enteroConsulta(100_000).default(1), limite: enteroConsulta(100).default(20) });
const fecha = z.iso.datetime({ offset: true }).transform((valor) => new Date(valor)).pipe(z.date()).nullable();
const datos = z.strictObject({
  objetivo: z.enum(OBJETIVOS),
  varianteId: z.uuid().transform((valor) => valor.toLowerCase()).nullable(),
  audiencia: z.enum(AUDIENCIAS),
  dni: z.string().length(8).regex(/^[0-9]+$/u).nullable(),
  tipo: z.enum(TIPOS),
  valor: z.number().int().min(1).max(VALOR_MAXIMO),
  desde: fecha,
  hasta: fecha,
  activa: z.boolean(),
});
const creacion = datos.extend({
  varianteId: datos.shape.varianteId.default(null),
  dni: datos.shape.dni.default(null),
  desde: fecha.default(null),
  hasta: fecha.default(null),
  activa: z.boolean().default(true),
});
const cambios = z.strictObject({
  objetivo: datos.shape.objetivo.exactOptional(),
  varianteId: datos.shape.varianteId.exactOptional(),
  audiencia: datos.shape.audiencia.exactOptional(),
  dni: datos.shape.dni.exactOptional(),
  tipo: datos.shape.tipo.exactOptional(),
  valor: datos.shape.valor.exactOptional(),
  desde: fecha.exactOptional(),
  hasta: fecha.exactOptional(),
  activa: datos.shape.activa.exactOptional(),
}).refine((valor) => Object.keys(valor).length > 0);

export function registrarRutasDescuentos(
  app: FastifyInstance,
  { pool, autenticar }: { pool: pg.Pool; autenticar: Autenticar },
): void {
  const servicio = crearServicioDescuentos(pool);

  async function autenticarAdmin(peticion: FastifyRequest) {
    const { usuario } = await autenticar(peticion);
    exigirAdmin(usuario);
    return usuario;
  }

  app.get(RUTA, async (peticion) => {
    await autenticarAdmin(peticion);
    const { pagina, limite } = consulta.parse(peticion.query);
    const filas = await listar(pool, pagina, limite);
    return { datos: filas.slice(0, limite), pagina, limite, hayMas: filas.length > limite };
  });

  app.get(`${RUTA}/:id`, async (peticion) => {
    await autenticarAdmin(peticion);
    const { id } = parametrosId.parse(peticion.params);
    return buscar(pool, id);
  });

  app.post(RUTA, async (peticion, respuesta) => {
    const { id } = await autenticarAdmin(peticion);
    const regla = await servicio.crear(id, creacion.parse(peticion.body));
    return respuesta.status(201).header("location", `${RUTA}/${regla.id}`).send(regla);
  });

  app.patch(`${RUTA}/:id`, async (peticion) => {
    const usuario = await autenticarAdmin(peticion);
    const { id } = parametrosId.parse(peticion.params);
    return servicio.cambiar(usuario.id, id, cambios.parse(peticion.body));
  });
}
