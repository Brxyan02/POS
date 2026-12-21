import type pg from "pg";
import { ErrorDominio } from "../../shared/errores.ts";
import { calcularStock, exigirCantidadVenta, type LineaStockVenta } from "../dominio/inventario.ts";
import * as inventario from "../infraestructura/repositorioInventario.ts";

interface DatosVenta {
  ventaId: string;
  usuarioId: string;
}

function agruparLineas(lineas: readonly LineaStockVenta[]): Map<string, number> {
  if (lineas.length === 0) throw new ErrorDominio("INVALIDO", "La venta requiere al menos una línea");
  const cantidades = new Map<string, number>();
  for (const { varianteId, cantidad } of lineas) {
    const id = varianteId.toLowerCase();
    exigirCantidadVenta(cantidad);
    const total = (cantidades.get(id) ?? 0) + cantidad;
    exigirCantidadVenta(total);
    cantidades.set(id, total);
  }
  return cantidades;
}

async function moverStockVenta(
  db: pg.PoolClient,
  datos: DatosVenta & { tipo: "VENTA" | "ANULACION"; motivo: string },
  lineas: readonly LineaStockVenta[],
): Promise<void> {
  const cantidades = agruparLineas(lineas);
  if (await inventario.existeMovimientoVenta(db, datos.ventaId, datos.tipo)) {
    throw new ErrorDominio("CONFLICTO", "El movimiento de esta venta ya fue registrado");
  }
  const stocks = await inventario.bloquearStock(db, [...cantidades.keys()]);
  const movimientos = stocks.map(({ varianteId, stockActual }) => {
    const unidades = cantidades.get(varianteId);
    if (unidades === undefined) throw new Error("No se encontró la cantidad de la variante bloqueada");
    const cantidad = datos.tipo === "VENTA" ? -unidades : unidades;
    calcularStock(stockActual, cantidad);
    return { ...datos, varianteId, cantidad };
  });
  for (const movimiento of movimientos) await inventario.insertarMovimiento(db, movimiento);
}

export async function descontarStockVenta(
  db: pg.PoolClient,
  { ventaId, usuarioId, lineas }: DatosVenta & { lineas: readonly LineaStockVenta[] },
): Promise<void> {
  await inventario.bloquearMovimientosVenta(db, ventaId);
  await moverStockVenta(db, { ventaId, usuarioId, motivo: "Venta", tipo: "VENTA" }, lineas);
}

export async function devolverStockAnulacion(
  db: pg.PoolClient,
  { ventaId, usuarioId, motivo }: DatosVenta & { motivo: string },
): Promise<void> {
  await inventario.bloquearMovimientosVenta(db, ventaId);
  const lineas = await inventario.obtenerLineasVendidas(db, ventaId);
  if (lineas.length === 0) throw new ErrorDominio("NO_ENCONTRADO", "No se encontraron movimientos de la venta");
  await moverStockVenta(db, { ventaId, usuarioId, motivo, tipo: "ANULACION" }, lineas);
}
