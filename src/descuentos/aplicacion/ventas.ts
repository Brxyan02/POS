import type pg from "pg";
import { calcularDescuento, type DescuentoVenta, type LineaParaDescuento } from "../dominio/calculo.ts";
import { consultarAplicables } from "../infraestructura/repositorioDescuentos.ts";

export async function calcularDescuentoVenta(
  db: pg.PoolClient,
  { lineas, dni, instante }: { lineas: readonly LineaParaDescuento[]; dni: string; instante: Date },
): Promise<DescuentoVenta> {
  const variantes = [...new Set(lineas.map(({ varianteId }) => varianteId.toLowerCase()))];
  const reglas = await consultarAplicables(db, variantes, dni, instante);
  return calcularDescuento(lineas, reglas);
}
