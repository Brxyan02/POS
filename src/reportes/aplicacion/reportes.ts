import type pg from "pg";
import { conTransaccion } from "../../shared/base-datos/transaccion.ts";
import { desplazarFecha, type RangoFechas } from "../../shared/fechasLima.ts";
import { consultas, consultar, parametrosRango, type ConsultaReporte } from "../infraestructura/repositorioReportes.ts";

export function crearServicioReportes(pool: pg.Pool) {
  function leer<T>(operacion: (db: pg.PoolClient) => Promise<T>): Promise<T> {
    return conTransaccion(pool, async (db) => {
      await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
      await db.query("SET LOCAL statement_timeout = '5s'");
      return operacion(db);
    });
  }

  return {
    resumen: (fecha: string) => leer(async (db) => {
      const parametros = [fecha, fecha];
      const [totales] = await consultar(db, consultas.resumen, parametros);
      const pagos = await consultar(db, consultas.pagos, parametros);
      const anulaciones = await consultar(db, consultas.anulaciones, [...parametros, null]);
      return { fecha, ...totales, pagos, anulaciones };
    }),
    ventas: (consulta: ConsultaReporte, rango: RangoFechas) => leer(async (db) => {
      const parametros = parametrosRango(rango);
      const datos = await consultar(db, consulta, parametros);
      const anulaciones = await consultar(db, consultas.anulaciones, [...parametros, null]);
      return { datos, anulaciones };
    }),
    cuadre: (rango: RangoFechas) => leer(async (db) => ({ datos: await consultar(db, consultas.cuadre, parametrosRango(rango)) })),
    stockBajo: () => leer(async (db) => ({ datos: await consultar(db, consultas.stock) })),
    cliente: (dni: string, rango: RangoFechas) => leer(async (db) => {
      const parametros = [...parametrosRango(rango), dni];
      const datos = await consultar(db, consultas.cliente, parametros);
      const anulaciones = await consultar(db, consultas.anulaciones, parametros);
      return { datos, anulaciones };
    }),
    panel: (fecha: string) => leer(async (db) => {
      const ventasPorDia = await consultar(db, consultas.dias, [desplazarFecha(fecha, -6), fecha]);
      const [indicadores] = await consultar(db, consultas.indicadores, [fecha, fecha]);
      const [resumen] = await consultar(db, consultas.resumen, [fecha, fecha]);
      return {
        fecha, ventasHoy: resumen?.ventas ?? 0, totalHoyCentimos: resumen?.totalCentimos ?? 0,
        ticketPromedioHoyCentimos: resumen?.ticketPromedioCentimos ?? 0, ...indicadores, ventasPorDia,
      };
    }),
  };
}
