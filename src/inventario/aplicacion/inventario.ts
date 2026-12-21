import type pg from "pg";
import { registrarEvento } from "../../auditoria/index.ts";
import { esAdminActivoBloqueando } from "../../identidad/index.ts";
import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { conTransaccion } from "../../shared/base-datos/transaccion.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import { calcularStock } from "../dominio/inventario.ts";
import * as inventario from "../infraestructura/repositorioInventario.ts";

async function obtenerStock(db: pg.PoolClient, varianteId: string) {
  const [stock] = await inventario.bloquearStock(db, [varianteId]);
  if (stock === undefined) throw new Error("No se devolvió el stock bloqueado");
  return stock;
}

export function crearServicioInventario(pool: Consultable) {
  function escribir<T>(usuarioId: string, operacion: (db: pg.PoolClient) => Promise<T>): Promise<T> {
    return conTransaccion(pool, async (db) => {
      if (!(await esAdminActivoBloqueando(db, usuarioId))) throw new ErrorDominio("PROHIBIDO", "Se requiere rol ADMIN");
      return operacion(db);
    });
  }

  return {
    mover(datos: { usuarioId: string; varianteId: string; tipo: "INGRESO" | "AJUSTE"; cantidad: number; motivo: string }) {
      return escribir(datos.usuarioId, async (db) => {
        const { usuarioId, varianteId, tipo, cantidad } = datos;
        const actual = await obtenerStock(db, varianteId);
        const stockActual = calcularStock(actual.stockActual, cantidad);
        const movimiento = await inventario.insertarMovimiento(db, { ...datos, ventaId: null });
        await registrarEvento(db, {
          usuarioId,
          accion: tipo === "INGRESO" ? "STOCK_INGRESO" : "STOCK_AJUSTE",
          entidad: "variante",
          entidadId: varianteId,
          anterior: { stockActual: actual.stockActual },
          nuevo: { stockActual, cantidad, movimientoId: movimiento.id },
        });
        return movimiento;
      });
    },

    fijarMinimo(usuarioId: string, varianteId: string, stockMinimo: number) {
      return escribir(usuarioId, async (db) => {
        const actual = await obtenerStock(db, varianteId);
        if (stockMinimo === actual.stockMinimo) return actual;
        await inventario.cambiarMinimo(db, varianteId, stockMinimo);
        await registrarEvento(db, {
          usuarioId,
          accion: "STOCK_MINIMO_CAMBIADO",
          entidad: "variante",
          entidadId: varianteId,
          anterior: { stockMinimo: actual.stockMinimo },
          nuevo: { stockMinimo },
        });
        return { ...actual, stockMinimo };
      });
    },
  };
}
