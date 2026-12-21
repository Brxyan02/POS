import { ErrorDominio } from "../../shared/errores.ts";

export const TIPOS_MOVIMIENTO = ["INGRESO", "EGRESO"] as const;
const METODOS_PAGO = ["EFECTIVO", "TARJETA", "YAPE"] as const;

export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];
export type MetodoPagoCaja = (typeof METODOS_PAGO)[number];

export interface PagoCaja {
  metodo: MetodoPagoCaja;
  monto: number;
}

export interface DatosMovimientoCaja {
  tipo: TipoMovimiento;
  monto: number;
  motivo: string;
}

export interface MovimientoCaja extends DatosMovimientoCaja {
  id: string;
  sesionCajaId: string;
  ocurridoEn: Date;
  ventaId: string | null;
}

export interface SesionCaja {
  id: string;
  usuarioId: string;
  estado: "ABIERTA" | "CERRADA";
  montoInicial: number;
  abiertaEn: Date;
  cerradaEn: Date | null;
  efectivoContado: number | null;
  efectivoEsperado: number;
  diferencia: number | null;
  totalTarjeta: number;
  totalYape: number;
}

export type TotalesPagoCaja = Record<MetodoPagoCaja, number>;

export function exigirMontoValido(monto: number): void {
  if (!Number.isSafeInteger(monto) || monto < 0) {
    throw new ErrorDominio("INVALIDO", "El monto debe expresarse en céntimos enteros no negativos");
  }
}

export function totalizarPagos(pagos: readonly PagoCaja[]): TotalesPagoCaja {
  if (pagos.length === 0) throw new ErrorDominio("INVALIDO", "Se requiere al menos un pago");
  const totales = new Map<MetodoPagoCaja, number>();
  for (const { metodo, monto } of pagos) {
    if (!METODOS_PAGO.includes(metodo)) throw new ErrorDominio("INVALIDO", "Método de pago inválido");
    exigirMontoValido(monto);
    const total = (totales.get(metodo) ?? 0) + monto;
    exigirMontoValido(total);
    totales.set(metodo, total);
  }
  return {
    EFECTIVO: totales.get("EFECTIVO") ?? 0,
    TARJETA: totales.get("TARJETA") ?? 0,
    YAPE: totales.get("YAPE") ?? 0,
  };
}

export function exigirEfectivoDisponible(efectivoEsperado: number, egreso: number): void {
  if (egreso > efectivoEsperado) throw new ErrorDominio("CONFLICTO", "Efectivo insuficiente en la sesión de caja");
}
