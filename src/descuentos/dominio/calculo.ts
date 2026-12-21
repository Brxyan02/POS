import { ErrorDominio } from "../../shared/errores.ts";
import type { ReglaDescuento } from "./descuento.ts";

export interface LineaParaDescuento {
  varianteId: string;
  cantidad: number;
  precioUnitarioCentimos: number;
}

export interface DescuentoAplicado {
  reglaId: string;
  tipo: ReglaDescuento["tipo"];
  valor: number;
  descuentoCentimos: number;
}

interface DescuentoLinea extends DescuentoAplicado {
  indiceLinea: number;
}

export type DescuentoVenta =
  | { objetivo: "NINGUNO"; descuentoCentimos: 0 }
  | { objetivo: "ITEM"; descuentoCentimos: number; lineas: DescuentoLinea[] }
  | ({ objetivo: "VENTA" } & DescuentoAplicado);

function importeLinea({ cantidad, precioUnitarioCentimos }: LineaParaDescuento): bigint {
  if (!Number.isSafeInteger(cantidad) || cantidad < 1 ||
      !Number.isSafeInteger(precioUnitarioCentimos) || precioUnitarioCentimos < 0) {
    throw new ErrorDominio("INVALIDO", "Cantidad o precio inválido");
  }
  return BigInt(cantidad) * BigInt(precioUnitarioCentimos);
}

function porcentajeRedondeadoAlCentimo(base: bigint, porcentaje: bigint): bigint {
  return (base * porcentaje + 50n) / 100n;
}

function mejorAhorro(base: bigint, reglas: readonly ReglaDescuento[]): DescuentoAplicado | undefined {
  let mejor: DescuentoAplicado | undefined;
  for (const regla of reglas) {
    const valor = BigInt(regla.valor);
    const ahorro = regla.tipo === "PORCENTAJE" ? porcentajeRedondeadoAlCentimo(base, valor) : valor;
    const descuentoCentimos = Number(ahorro > base ? base : ahorro);
    if (descuentoCentimos === 0) continue;
    if (mejor === undefined || descuentoCentimos > mejor.descuentoCentimos ||
        (descuentoCentimos === mejor.descuentoCentimos && regla.id < mejor.reglaId)) {
      mejor = { reglaId: regla.id, tipo: regla.tipo, valor: regla.valor, descuentoCentimos };
    }
  }
  return mejor;
}

export function calcularDescuento(
  lineas: readonly LineaParaDescuento[],
  reglas: readonly ReglaDescuento[],
): DescuentoVenta {
  const importes = lineas.map((linea) => ({ varianteId: linea.varianteId.toLowerCase(), importe: importeLinea(linea) }));
  const totalBruto = importes.reduce((total, { importe }) => total + importe, 0n);
  if (totalBruto > BigInt(Number.MAX_SAFE_INTEGER)) throw new ErrorDominio("INVALIDO", "Total fuera de rango");

  if (new Set(importes.map(({ varianteId }) => varianteId)).size !== importes.length) {
    throw new ErrorDominio("INVALIDO", "Cada variante debe ir en una sola línea");
  }

  const reglasVenta: ReglaDescuento[] = [];
  const reglasPorVariante = new Map<string, ReglaDescuento[]>();
  for (const regla of reglas) {
    if (regla.objetivo === "VENTA") reglasVenta.push(regla);
    else if (regla.varianteId !== null) {
      const delItem = reglasPorVariante.get(regla.varianteId);
      if (delItem === undefined) reglasPorVariante.set(regla.varianteId, [regla]);
      else delItem.push(regla);
    }
  }

  const porLinea: DescuentoLinea[] = [];
  let totalItems = 0;
  importes.forEach(({ varianteId, importe }, indiceLinea) => {
    const ahorro = mejorAhorro(importe, reglasPorVariante.get(varianteId) ?? []);
    if (ahorro === undefined) return;
    porLinea.push({ indiceLinea, ...ahorro });
    totalItems += ahorro.descuentoCentimos;
  });

  const venta = mejorAhorro(totalBruto, reglasVenta);
  if (venta !== undefined && venta.descuentoCentimos > totalItems) return { objetivo: "VENTA", ...venta };
  if (totalItems > 0) return { objetivo: "ITEM", descuentoCentimos: totalItems, lineas: porLinea };
  return { objetivo: "NINGUNO", descuentoCentimos: 0 };
}
