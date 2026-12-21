import type pg from "pg";
import { registrarEvento } from "../../auditoria/index.ts";
import { exigirEfectivoDisponible, exigirMontoValido, totalizarPagos, type PagoCaja, type SesionCaja } from "../dominio/caja.ts";
import * as caja from "../infraestructura/repositorioCaja.ts";

export async function exigirSesionCajaAbierta(db: pg.PoolClient, usuarioId: string): Promise<SesionCaja> {
  const id = await caja.bloquearAbierta(db, usuarioId);
  return caja.buscar(db, id, usuarioId);
}

export async function registrarPagosVenta(
  db: pg.PoolClient,
  datos: { usuarioId: string; sesionCajaId: string; ventaId: string; pagos: readonly PagoCaja[] },
): Promise<void> {
  const { usuarioId, sesionCajaId, ventaId, pagos } = datos;
  const totales = totalizarPagos(pagos);
  await caja.bloquearPropia(db, sesionCajaId, usuarioId);
  const sesion = await caja.buscar(db, sesionCajaId, usuarioId);
  exigirMontoValido(sesion.efectivoEsperado + totales.EFECTIVO);
  exigirMontoValido(sesion.totalTarjeta + totales.TARJETA);
  exigirMontoValido(sesion.totalYape + totales.YAPE);
  await caja.insertarPagos(db, sesionCajaId, ventaId, totales);
}

export async function registrarReembolsoAnulacion(
  db: pg.PoolClient,
  datos: { usuarioId: string; ventaId: string },
): Promise<{ sesionCajaId: string; monto: number }> {
  const { usuarioId, ventaId } = datos;
  const sesion = await exigirSesionCajaAbierta(db, usuarioId);
  const monto = await caja.obtenerEfectivoDeVenta(db, ventaId);
  if (monto > 0) {
    exigirEfectivoDisponible(sesion.efectivoEsperado, monto);
    const movimiento = await caja.insertarMovimiento(db, sesion.id, { tipo: "EGRESO", monto, motivo: "Anulación de venta" }, ventaId);
    await registrarEvento(db, {
      usuarioId,
      accion: "CAJA_REEMBOLSO",
      entidad: "sesion_caja",
      entidadId: sesion.id,
      anterior: { efectivoEsperado: sesion.efectivoEsperado },
      nuevo: { efectivoEsperado: sesion.efectivoEsperado - monto, monto, movimientoId: movimiento.id, ventaId },
    });
  }
  return { sesionCajaId: sesion.id, monto };
}
