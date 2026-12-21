import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import { validarDni, type ServicioClientes } from "../../clientes/index.ts";
import type { Autenticar } from "../../identidad/index.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import { crearServicioVentas } from "../aplicacion/ventas.ts";
import { CobroRepetido } from "../dominio/venta.ts";

const RUTA = "/api/ventas";
const uuid = z.uuid().transform((valor) => valor.toLowerCase());
const parametros = z.object({ id: uuid });
const dni = z.string().transform(validarDni);
const centimos = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const pago = z.union([
  z.strictObject({ metodo: z.literal("EFECTIVO"), monto: centimos, recibido: centimos.optional() }),
  z.strictObject({ metodo: z.enum(["TARJETA", "YAPE"]), monto: centimos }),
]);
const lineas = z.array(z.strictObject({ varianteId: uuid, cantidad: z.number().int().min(1).max(2_147_483_647) })).min(1).max(100);
const cotizacion = z.strictObject({ dni, lineas });
const cobro = z.strictObject({
  dni,
  lineas,
  pagos: z.array(pago).min(1).max(20),
  solicitudId: uuid.optional(),
});
const motivoAnulacion = z.strictObject({
  motivo: z.string().trim().min(1).max(240).refine((valor) => !valor.includes("\0")),
});
const enteroConsulta = (maximo: number) => z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(1).max(maximo));
const consulta = z.strictObject({ pagina: enteroConsulta(100_000).default(1), limite: enteroConsulta(100).default(20), dni: dni.optional() });

interface OpcionesRutas {
  pool: pg.Pool;
  autenticar: Autenticar;
  clientes: ServicioClientes;
  ahora: () => Date;
}

export function registrarRutasVentas(app: FastifyInstance, { pool, autenticar, clientes, ahora }: OpcionesRutas): void {
  const servicio = crearServicioVentas({ pool, clientes, ahora });

  app.get(RUTA, async (peticion) => {
    const { usuario } = await autenticar(peticion);
    return servicio.listar(usuario, consulta.parse(peticion.query));
  });

  app.get(`${RUTA}/:id`, async (peticion) => {
    const { usuario } = await autenticar(peticion);
    return servicio.consultar(usuario, parametros.parse(peticion.params).id);
  });

  app.get(`${RUTA}/:id/comprobante`, async (peticion) => {
    const { usuario } = await autenticar(peticion);
    return servicio.comprobante(usuario, parametros.parse(peticion.params).id);
  });

  app.post(`${RUTA}/cotizacion`, async (peticion) => {
    const { modo } = await autenticar(peticion);
    if (modo !== "CAJA") throw new ErrorDominio("PROHIBIDO", "Activa el modo caja para cobrar");
    const datos = cotizacion.parse(peticion.body);
    return servicio.cotizar(datos.dni, datos.lineas);
  });

  app.post(RUTA, async (peticion, respuesta) => {
    const { usuario, modo } = await autenticar(peticion);
    if (modo !== "CAJA") throw new ErrorDominio("PROHIBIDO", "Activa el modo caja para cobrar");
    try {
      const venta = await servicio.cobrar(usuario.id, cobro.parse(peticion.body));
      return await respuesta.status(201).header("location", `${RUTA}/${venta.id}`).send(venta);
    } catch (error) {
      if (error instanceof CobroRepetido) respuesta.header("location", `${RUTA}/${error.ventaId}`);
      throw error;
    }
  });

  app.post(`${RUTA}/:id/anulacion`, async (peticion) => {
    const { usuario } = await autenticar(peticion);
    const { id } = parametros.parse(peticion.params);
    return servicio.anular(usuario.id, id, motivoAnulacion.parse(peticion.body).motivo);
  });
}
