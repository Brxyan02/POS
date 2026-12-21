import type { FastifyInstance, FastifyReply } from "fastify";
import type pg from "pg";
import { z } from "zod";
import { validarDni } from "../../clientes/index.ts";
import { exigirAdmin, type Autenticar } from "../../identidad/index.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import { camposRango, diasEntre, fechaCalendario, fechaLima, ordenado } from "../../shared/fechasLima.ts";
import { crearServicioReportes } from "../aplicacion/reportes.ts";
import { crearCsv, type FilaReporte, type SeccionCsv } from "../dominio/csv.ts";
import { consultas } from "./repositorioReportes.ts";

const formato = { formato: z.enum(["json", "csv"]).default("json") };
const rango = z.strictObject({ ...camposRango, ...formato }).refine(ordenado);
const resumen = z.strictObject({ fecha: fechaCalendario.optional(), ...formato });
const historial = z.strictObject({ dni: z.string().transform(validarDni), ...camposRango, ...formato }).refine(ordenado);
const RUTA = "/api/reportes";

function exportar(respuesta: FastifyReply, reporte: string, secciones: SeccionCsv[]) {
  return respuesta
    .header("content-disposition", `attachment; filename="${reporte}.csv"`)
    .type("text/csv; charset=utf-8")
    .send(crearCsv(secciones));
}

function seccion(nombre: string, consulta: { columnas: readonly string[] }, filas: FilaReporte[]): SeccionCsv {
  return { nombre, columnas: consulta.columnas, filas };
}

function seccionesListado(
  consulta: { columnas: readonly string[] }, { datos, anulaciones }: { datos: FilaReporte[]; anulaciones?: FilaReporte[] },
) {
  return [
    seccion("datos", consulta, datos),
    ...(anulaciones === undefined ? [] : [seccion("anulaciones", consultas.anulaciones, anulaciones)]),
  ];
}

export function registrarRutasReportes(
  app: FastifyInstance,
  { pool, autenticar, ahora }: { pool: pg.Pool; autenticar: Autenticar; ahora: () => Date },
): void {
  const servicio = crearServicioReportes(pool);

  app.get(`${RUTA}/resumen-dia`, async (peticion, respuesta) => {
    exigirAdmin((await autenticar(peticion)).usuario);
    const consulta = resumen.parse(peticion.query);
    const resultado = await servicio.resumen(consulta.fecha ?? fechaLima(ahora()));
    if (consulta.formato === "json") return resultado;
    const { pagos, anulaciones, ...totales } = resultado;
    return exportar(respuesta, "resumen-dia", [
      seccion("resumen", consultas.resumen, [totales]),
      seccion("pagos", consultas.pagos, pagos),
      seccion("anulaciones", consultas.anulaciones, anulaciones),
    ]);
  });

  const listados = [
    ["ventas-por-dia", consultas.dias],
    ["ventas-por-cajero", consultas.cajeros],
    ["ventas-por-producto", consultas.productos],
    ["ventas-por-variante", consultas.variantes],
    ["ventas-por-metodo-pago", consultas.pagos],
  ] as const;

  for (const [reporte, definicion] of listados) {
    app.get(`${RUTA}/${reporte}`, async (peticion, respuesta) => {
      exigirAdmin((await autenticar(peticion)).usuario);
      const consulta = rango.parse(peticion.query);
      const desde = consulta.desde ?? consulta.hasta ?? fechaLima(ahora());
      const hasta = consulta.hasta ?? desde;
      if (diasEntre(desde, hasta) > 365) {
        throw new ErrorDominio("INVALIDO", "El reporte admite hasta 366 días");
      }
      const resultado = await servicio.ventas(definicion, { desde, hasta });
      if (consulta.formato === "json") return resultado;
      return exportar(respuesta, reporte, seccionesListado(definicion, resultado));
    });
  }

  app.get(`${RUTA}/cuadre-caja`, async (peticion, respuesta) => {
    exigirAdmin((await autenticar(peticion)).usuario);
    const consulta = rango.parse(peticion.query);
    const resultado = await servicio.cuadre(consulta);
    if (consulta.formato === "json") return resultado;
    return exportar(respuesta, "cuadre-caja", seccionesListado(consultas.cuadre, resultado));
  });

  app.get(`${RUTA}/stock-bajo`, async (peticion, respuesta) => {
    exigirAdmin((await autenticar(peticion)).usuario);
    const consulta = z.strictObject(formato).parse(peticion.query);
    const resultado = await servicio.stockBajo();
    if (consulta.formato === "json") return resultado;
    return exportar(respuesta, "stock-bajo", seccionesListado(consultas.stock, resultado));
  });

  app.get(`${RUTA}/historial-cliente`, async (peticion, respuesta) => {
    exigirAdmin((await autenticar(peticion)).usuario);
    const consulta = historial.parse(peticion.query);
    const resultado = await servicio.cliente(consulta.dni, consulta);
    if (consulta.formato === "json") return resultado;
    return exportar(respuesta, "historial-cliente", seccionesListado(consultas.cliente, resultado));
  });

  app.get(`${RUTA}/panel`, async (peticion) => {
    exigirAdmin((await autenticar(peticion)).usuario);
    z.strictObject({}).parse(peticion.query);
    return servicio.panel(fechaLima(ahora()));
  });
}
