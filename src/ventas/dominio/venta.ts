import type { Cliente } from "../../clientes/index.ts";
import type { DescuentoAplicado, DescuentoVenta, LineaParaDescuento } from "../../descuentos/index.ts";
import { ErrorDominio } from "../../shared/errores.ts";

export interface LineaSolicitada {
  varianteId: string;
  cantidad: number;
}

type LineaCotizada = LineaParaDescuento & { nombre: string; sku: string };

export interface LineaVenta extends LineaCotizada {
  descuento: DescuentoAplicado | null;
  importeCentimos: number;
}

export type PagoSolicitado =
  | { metodo: "EFECTIVO"; monto: number; recibido?: number | undefined }
  | { metodo: "TARJETA" | "YAPE"; monto: number };

export interface PagoVenta {
  metodo: PagoSolicitado["metodo"];
  monto: number;
  recibido: number | null;
  vuelto: number | null;
}

export interface Anulacion {
  usuarioId: string;
  sesionCajaId: string;
  motivo: string;
  ocurridaEn: Date;
}

export type ClienteVenta = Pick<Cliente, "dni" | "estado"> & { nombres?: string; apellidos?: string };

export interface ResumenVenta {
  id: string;
  serie: "I001";
  correlativo: number;
  estado: "COMPLETADA" | "ANULADA";
  vendedorId: string;
  sesionCajaId: string;
  ocurridaEn: Date;
  totalCentimos: number;
  baseImponibleCentimos: number;
  igvCentimos: number;
}

export interface Venta extends ResumenVenta {
  cliente: ClienteVenta;
  lineas: LineaVenta[];
  pagos: PagoVenta[];
  descuentoVenta: DescuentoAplicado | null;
  anulacion: Anulacion | null;
}

export interface LiquidacionVenta {
  lineas: LineaVenta[];
  pagos: PagoVenta[];
  descuentoVenta: DescuentoAplicado | null;
  totalCentimos: number;
}

export class CobroRepetido extends ErrorDominio {
  readonly ventaId: string;

  constructor(ventaId: string) {
    super("CONFLICTO", "Ya se registró un cobro con ese identificador de solicitud");
    this.ventaId = ventaId;
  }
}

function liquidarPago(pago: PagoSolicitado): PagoVenta {
  if (pago.metodo !== "EFECTIVO") return { ...pago, recibido: null, vuelto: null };
  const recibido = pago.recibido ?? pago.monto;
  if (recibido < pago.monto) throw new ErrorDominio("INVALIDO", "El efectivo recibido es menor que el monto del pago");
  return { metodo: pago.metodo, monto: pago.monto, recibido, vuelto: recibido - pago.monto };
}

function liquidarPagos(pagos: readonly PagoSolicitado[], total: number): PagoVenta[] {
  if (total === 0 && (pagos.length !== 1 || pagos[0]?.metodo !== "EFECTIVO" || pagos[0].monto !== 0 ||
      (pagos[0].recibido ?? 0) !== 0)) {
    throw new ErrorDominio("INVALIDO", "Una venta sin importe requiere un único pago en efectivo de cero");
  }
  const suma = pagos.reduce((monto, pago) => monto + BigInt(pago.monto), 0n);
  if (suma !== BigInt(total) || (total > 0 && pagos.some(({ monto }) => monto === 0))) {
    throw new ErrorDominio("INVALIDO", "Los pagos deben ser positivos y sumar el total de la venta");
  }
  return pagos.map(liquidarPago);
}

export function cotizarVenta(
  cotizadas: readonly LineaCotizada[], descuento: DescuentoVenta,
): Omit<LiquidacionVenta, "pagos"> {
  const porLinea = new Map<number, DescuentoAplicado>();
  if (descuento.objetivo === "ITEM") {
    for (const { indiceLinea, ...ahorro } of descuento.lineas) porLinea.set(indiceLinea, ahorro);
  }
  const lineas = cotizadas.map((linea, indice) => {
    const aplicado = porLinea.get(indice) ?? null;
    const importeCentimos = linea.cantidad * linea.precioUnitarioCentimos - (aplicado?.descuentoCentimos ?? 0);
    return { ...linea, descuento: aplicado, importeCentimos };
  });
  const descuentoVenta = descuento.objetivo === "VENTA"
    ? { reglaId: descuento.reglaId, tipo: descuento.tipo, valor: descuento.valor, descuentoCentimos: descuento.descuentoCentimos }
    : null;
  const totalCentimos = lineas.reduce((total, linea) => total + linea.importeCentimos, 0) -
    (descuentoVenta?.descuentoCentimos ?? 0);
  return { lineas, descuentoVenta, totalCentimos };
}

export function liquidarVenta(
  cotizadas: readonly LineaCotizada[], descuento: DescuentoVenta, pagos: readonly PagoSolicitado[],
): LiquidacionVenta {
  const cotizacion = cotizarVenta(cotizadas, descuento);
  return { ...cotizacion, pagos: liquidarPagos(pagos, cotizacion.totalCentimos) };
}
