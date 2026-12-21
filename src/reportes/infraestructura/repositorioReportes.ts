import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import type { RangoFechas } from "../../shared/fechasLima.ts";
import type { FilaReporte } from "../dominio/csv.ts";

export interface ConsultaReporte {
  sql: string;
  columnas: readonly string[];
  enteros: readonly string[];
}

export const parametrosRango = ({ desde, hasta }: RangoFechas) => [desde ?? null, hasta ?? null];

function rango(columna: "v.ocurrida_en" | "c.cerrada_en" | "a.ocurrida_en"): string {
  return `($1::date IS NULL OR ${columna} >= ($1::date::timestamp AT TIME ZONE 'America/Lima'))
      AND ($2::date IS NULL OR ${columna} < (($2::date + 1)::timestamp AT TIME ZONE 'America/Lima'))`;
}

const VENTA_EN_RANGO = rango("v.ocurrida_en");
const COMPLETADA = `${VENTA_EN_RANGO} AND v.estado = 'COMPLETADA'`;
const DIA_VENTA = "(v.ocurrida_en AT TIME ZONE 'America/Lima')::date";
const TOTALES = ["ventas", "totalCentimos"];
const RECAUDACION = `count(*) AS ventas, COALESCE(sum(v.total_centimos), 0) AS "totalCentimos"`;
const VENTA = `v.id AS "ventaId", v.serie, v.correlativo, v.vendedor_id AS "vendedorId",
  v.ocurrida_en AS "vendidaEn", v.total_centimos AS "totalCentimos"`;
const COLUMNAS_VENTA = ["ventaId", "serie", "correlativo", "vendedorId", "vendidaEn", "totalCentimos"];
const LINEAS_NETAS = `WITH lineas AS (
    SELECT l.variante_id, l.cantidad, l.importe_centimos, v.descuento_venta_centimos,
           v.total_centimos + v.descuento_venta_centimos AS subtotal,
           sum(l.importe_centimos) OVER (PARTITION BY v.id ORDER BY l.orden ROWS UNBOUNDED PRECEDING) AS acumulado
      FROM ventas v JOIN lineas_venta l ON l.venta_id = v.id
     WHERE ${COMPLETADA}
  ), netas AS (
    SELECT variante_id, cantidad, importe_centimos - COALESCE(
        div(descuento_venta_centimos * acumulado, NULLIF(subtotal, 0)) -
        div(descuento_venta_centimos * (acumulado - importe_centimos), NULLIF(subtotal, 0)), 0
      ) AS importe
      FROM lineas
  )`;

export const consultas = {
  resumen: {
    sql: `SELECT ${RECAUDACION},
                 COALESCE(round(avg(v.total_centimos)), 0) AS "ticketPromedioCentimos"
            FROM ventas v WHERE ${COMPLETADA}`,
    columnas: ["fecha", ...TOTALES, "ticketPromedioCentimos"],
    enteros: [...TOTALES, "ticketPromedioCentimos"],
  },
  dias: {
    sql: `WITH por_dia AS (
             SELECT ${DIA_VENTA} AS fecha, ${RECAUDACION}
               FROM ventas v WHERE ${COMPLETADA} GROUP BY 1
           )
           SELECT d.fecha::date::text AS fecha, COALESCE(p.ventas, 0) AS ventas,
                  COALESCE(p."totalCentimos", 0) AS "totalCentimos"
             FROM generate_series($1::date::timestamp, $2::date::timestamp, interval '1 day') AS d(fecha)
             LEFT JOIN por_dia p ON p.fecha = d.fecha::date
            ORDER BY d.fecha`,
    columnas: ["fecha", ...TOTALES],
    enteros: TOTALES,
  },
  cajeros: {
    sql: `SELECT v.vendedor_id AS "vendedorId", u.nombre AS "vendedorNombre", ${RECAUDACION}
            FROM ventas v JOIN usuarios u ON u.id = v.vendedor_id
           WHERE ${COMPLETADA}
           GROUP BY v.vendedor_id, u.nombre ORDER BY "totalCentimos" DESC, v.vendedor_id`,
    columnas: ["vendedorId", "vendedorNombre", ...TOTALES],
    enteros: TOTALES,
  },
  productos: {
    sql: `${LINEAS_NETAS}
          SELECT p.id AS "productoId", p.nombre, sum(n.cantidad) AS unidades, sum(n.importe) AS "totalCentimos"
            FROM netas n JOIN variantes r ON r.id = n.variante_id JOIN productos p ON p.id = r.producto_id
           GROUP BY p.id ORDER BY unidades DESC, p.id`,
    columnas: ["productoId", "nombre", "unidades", "totalCentimos"],
    enteros: ["unidades", "totalCentimos"],
  },
  variantes: {
    sql: `${LINEAS_NETAS}
          SELECT p.id AS "productoId", p.nombre, r.id AS "varianteId", r.sku,
                 sum(n.cantidad) AS unidades, sum(n.importe) AS "totalCentimos"
            FROM netas n JOIN variantes r ON r.id = n.variante_id JOIN productos p ON p.id = r.producto_id
           GROUP BY p.id, r.id ORDER BY unidades DESC, r.id`,
    columnas: ["productoId", "nombre", "varianteId", "sku", "unidades", "totalCentimos"],
    enteros: ["unidades", "totalCentimos"],
  },
  pagos: {
    sql: `WITH importes AS (
             SELECT p.metodo, sum(p.monto) AS total
               FROM pagos_venta p JOIN ventas v ON v.id = p.venta_id
              WHERE ${COMPLETADA} GROUP BY p.metodo
           )
           SELECT m.metodo, COALESCE(i.total, 0) AS "totalCentimos"
             FROM (VALUES ('EFECTIVO'), ('TARJETA'), ('YAPE')) AS m(metodo)
             LEFT JOIN importes i USING (metodo) ORDER BY m.metodo`,
    columnas: ["metodo", "totalCentimos"],
    enteros: ["totalCentimos"],
  },
  cuadre: {
    sql: `SELECT c.id AS "sesionCajaId", c.usuario_id AS "usuarioId", u.nombre AS "usuarioNombre",
                 c.abierta_en AS "abiertaEn", c.cerrada_en AS "cerradaEn",
                 c.efectivo_esperado AS "efectivoEsperado", c.efectivo_contado AS "efectivoContado", c.diferencia
            FROM sesiones_caja c JOIN usuarios u ON u.id = c.usuario_id
           WHERE c.estado = 'CERRADA' AND ${rango("c.cerrada_en")}
           ORDER BY c.cerrada_en DESC, c.id DESC`,
    columnas: ["sesionCajaId", "usuarioId", "usuarioNombre", "abiertaEn", "cerradaEn", "efectivoEsperado", "efectivoContado", "diferencia"],
    enteros: ["efectivoEsperado", "efectivoContado", "diferencia"],
  },
  stock: {
    sql: `SELECT p.id AS "productoId", p.nombre, r.id AS "varianteId", r.sku,
                 r.stock_actual AS "stockActual", r.stock_minimo AS "stockMinimo"
            FROM variantes r JOIN productos p ON p.id = r.producto_id
           WHERE r.activo AND p.activo AND r.stock_actual <= r.stock_minimo
           ORDER BY r.stock_actual, r.sku`,
    columnas: ["productoId", "nombre", "varianteId", "sku", "stockActual", "stockMinimo"],
    enteros: [],
  },
  cliente: {
    sql: `SELECT ${VENTA} FROM ventas v WHERE ${COMPLETADA} AND v.dni = $3
           ORDER BY v.ocurrida_en DESC, v.correlativo DESC`,
    columnas: COLUMNAS_VENTA,
    enteros: ["correlativo", "totalCentimos"],
  },
  anulaciones: {
    sql: `SELECT ${VENTA}, a.ocurrida_en AS "anuladaEn", a.usuario_id AS "anuladorId", a.motivo
            FROM anulaciones_venta a JOIN ventas v ON v.id = a.venta_id
           WHERE ${VENTA_EN_RANGO} AND v.estado = 'ANULADA' AND ($3::text IS NULL OR v.dni = $3)
           ORDER BY a.ocurrida_en DESC, v.correlativo DESC`,
    columnas: [...COLUMNAS_VENTA, "anuladaEn", "anuladorId", "motivo"],
    enteros: ["correlativo", "totalCentimos"],
  },
  indicadores: {
    sql: `SELECT
            (SELECT count(*) FROM anulaciones_venta a WHERE ${rango("a.ocurrida_en")}) AS "anulacionesHoy",
            (SELECT count(*) FROM variantes r JOIN productos p ON p.id = r.producto_id
              WHERE r.activo AND p.activo AND r.stock_actual <= r.stock_minimo) AS "variantesStockBajo"`,
    columnas: ["anulacionesHoy", "variantesStockBajo"],
    enteros: ["anulacionesHoy", "variantesStockBajo"],
  },
} satisfies Record<string, ConsultaReporte>;

export async function consultar(
  db: Consultable, consulta: ConsultaReporte, parametros: readonly (string | null)[] = [],
): Promise<FilaReporte[]> {
  const { rows } = await db.query<FilaReporte>(`${consulta.sql} LIMIT 10001`, [...parametros]);
  if (rows.length > 10_000) throw new ErrorDominio("INVALIDO", "El reporte supera 10 000 filas; reduce el rango");
  return rows.map((fila) => {
    const valores = new Map(Object.entries(fila));
    for (const clave of consulta.enteros) {
      const valor = valores.get(clave);
      const entero = typeof valor === "string" ? Number(valor) : valor;
      if (typeof entero !== "number" || !Number.isSafeInteger(entero)) throw new RangeError(`Total fuera de rango: ${clave}`);
      valores.set(clave, entero);
    }
    return Object.fromEntries(valores);
  });
}
