import { ErrorDominio } from "../../shared/errores.ts";

export const MAX_STOCK = 2_147_483_647;

export interface StockVariante {
  varianteId: string;
  sku: string;
  stockActual: number;
  stockMinimo: number;
}

export interface MovimientoStock {
  id: string;
  varianteId: string;
  tipo: "INGRESO" | "VENTA" | "ANULACION" | "AJUSTE";
  cantidad: number;
  motivo: string;
  usuarioId: string;
  ocurridoEn: Date;
  ventaId: string | null;
}

export interface LineaStockVenta {
  varianteId: string;
  cantidad: number;
}

export function exigirCantidadVenta(cantidad: number): void {
  if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > MAX_STOCK) {
    throw new ErrorDominio("INVALIDO", "La cantidad de venta debe ser un entero positivo dentro del rango admitido");
  }
}

export function calcularStock(stockActual: number, cantidad: number): number {
  const nuevo = stockActual + cantidad;
  if (nuevo < 0) throw new ErrorDominio("CONFLICTO", "Stock insuficiente");
  if (nuevo > MAX_STOCK) throw new ErrorDominio("CONFLICTO", "El stock excedería el máximo admitido");
  return nuevo;
}
