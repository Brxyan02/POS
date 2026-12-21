import { registrarEvento } from "../../auditoria/index.ts";
import { esAdminActivoBloqueando, esUsuarioActivoBloqueando, type Usuario } from "../../identidad/index.ts";
import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { conTransaccion } from "../../shared/base-datos/transaccion.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import { exigirEfectivoDisponible, exigirMontoValido, type DatosMovimientoCaja } from "../dominio/caja.ts";
import * as caja from "../infraestructura/repositorioCaja.ts";

function alcanceLectura(actor: Usuario): string | null {
  return actor.rol === "ADMIN" ? null : actor.id;
}

export function crearServicioCaja(pool: Consultable, ahora?: () => Date) {
  return {
    listar: (actor: Usuario) => caja.listar(pool, alcanceLectura(actor)),

    consultar: (actor: Usuario, id: string) => caja.buscar(pool, id, alcanceLectura(actor)),

    async listarMovimientos(actor: Usuario, id: string) {
      await caja.buscar(pool, id, alcanceLectura(actor));
      return caja.listarMovimientos(pool, id);
    },

    abrir(usuarioId: string, montoInicial: number) {
      return conTransaccion(pool, async (db) => {
        const id = await caja.insertar(db, usuarioId, montoInicial, ahora?.());
        await registrarEvento(db, {
          usuarioId,
          accion: "CAJA_ABIERTA",
          entidad: "sesion_caja",
          entidadId: id,
          nuevo: { estado: "ABIERTA", montoInicial },
        });
        return caja.buscar(db, id, usuarioId);
      });
    },

    mover(usuarioId: string, id: string, datos: DatosMovimientoCaja) {
      return conTransaccion(pool, async (db) => {
        await caja.bloquearSesion(db, id, usuarioId);
        const actual = await caja.buscar(db, id, usuarioId);
        const variacion = datos.tipo === "EGRESO" ? -datos.monto : datos.monto;
        exigirEfectivoDisponible(actual.efectivoEsperado, -variacion);
        const efectivoEsperado = actual.efectivoEsperado + variacion;
        exigirMontoValido(efectivoEsperado);
        const movimiento = await caja.insertarMovimiento(db, id, datos);
        await registrarEvento(db, {
          usuarioId,
          accion: datos.tipo === "INGRESO" ? "CAJA_INGRESO" : "CAJA_EGRESO",
          entidad: "sesion_caja",
          entidadId: id,
          anterior: { efectivoEsperado: actual.efectivoEsperado },
          nuevo: { efectivoEsperado, movimientoId: movimiento.id, monto: movimiento.monto },
        });
        return movimiento;
      });
    },

    cerrar(actor: Usuario, id: string, efectivoContado: number, motivo?: string) {
      return conTransaccion(pool, async (db) => {
        if (!await esUsuarioActivoBloqueando(db, actor.id)) throw new ErrorDominio("PROHIBIDO", "El usuario no está activo");
        const alcance = actor.rol === "ADMIN" && await esAdminActivoBloqueando(db, actor.id) ? null : actor.id;
        await caja.bloquearSesion(db, id, alcance);
        const actual = await caja.buscar(db, id, alcance);
        if (actual.usuarioId !== actor.id && motivo === undefined) {
          throw new ErrorDominio("INVALIDO", "Se requiere un motivo para cerrar una sesión ajena");
        }
        await caja.cerrar(db, id, efectivoContado, ahora?.());
        const cerrada = await caja.buscar(db, id, alcance);
        await registrarEvento(db, {
          usuarioId: actor.id,
          accion: "CAJA_CERRADA",
          entidad: "sesion_caja",
          entidadId: id,
          anterior: { estado: actual.estado },
          nuevo: {
            estado: cerrada.estado, efectivoContado, efectivoEsperado: cerrada.efectivoEsperado,
            diferencia: cerrada.diferencia, usuarioId: actual.usuarioId,
            ...(motivo !== undefined && { motivo: motivo.replace(/[0-9]{8,}/gu, "[omitido]") }),
          },
        });
        return cerrada;
      });
    },
  };
}
