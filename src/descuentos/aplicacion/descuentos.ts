import type pg from "pg";
import { registrarEvento } from "../../auditoria/index.ts";
import { esAdminActivoBloqueando } from "../../identidad/index.ts";
import { conTransaccion } from "../../shared/base-datos/transaccion.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import { validarRegla, type DatosReglaDescuento, type ReglaDescuento } from "../dominio/descuento.ts";
import * as reglas from "../infraestructura/repositorioDescuentos.ts";

function estadoAuditable({ objetivo, varianteId, audiencia, tipo, valor, desde, hasta, activa }: DatosReglaDescuento) {
  return { objetivo, varianteId, audiencia, tipo, valor, desde, hasta, activa };
}

function hayCambios(anterior: ReglaDescuento, cambios: Partial<DatosReglaDescuento>): boolean {
  return Object.entries(cambios).some(([clave, nuevo]: [string, unknown]) => {
    const previo = anterior[clave as keyof DatosReglaDescuento];
    return nuevo instanceof Date && previo instanceof Date ? nuevo.getTime() !== previo.getTime() : nuevo !== previo;
  });
}

export function crearServicioDescuentos(pool: pg.Pool) {
  function escribir<T>(usuarioId: string, operacion: (db: pg.PoolClient) => Promise<T>): Promise<T> {
    return conTransaccion(pool, async (db) => {
      if (!(await esAdminActivoBloqueando(db, usuarioId))) throw new ErrorDominio("PROHIBIDO", "Se requiere rol ADMIN");
      return operacion(db);
    });
  }

  return {
    crear(usuarioId: string, datos: DatosReglaDescuento) {
      validarRegla(datos);
      return escribir(usuarioId, async (db) => {
        const creada = await reglas.insertar(db, datos);
        await registrarEvento(db, {
          usuarioId, accion: "REGLA_DESCUENTO_CREADA", entidad: "regla_descuento", entidadId: creada.id,
          nuevo: estadoAuditable(creada),
        });
        return creada;
      });
    },

    cambiar(usuarioId: string, id: string, cambios: Partial<DatosReglaDescuento>) {
      return escribir(usuarioId, async (db) => {
        const anterior = await reglas.buscar(db, id, true);
        const nuevo = { ...anterior, ...cambios };
        validarRegla(nuevo);
        if (!hayCambios(anterior, cambios)) return anterior;
        await reglas.actualizar(db, nuevo);
        const accion = anterior.activa === nuevo.activa ? "REGLA_DESCUENTO_MODIFICADA"
          : nuevo.activa ? "REGLA_DESCUENTO_REACTIVADA" : "REGLA_DESCUENTO_DESACTIVADA";
        await registrarEvento(db, {
          usuarioId, accion, entidad: "regla_descuento", entidadId: id,
          anterior: estadoAuditable(anterior),
          nuevo: { ...estadoAuditable(nuevo), cambioDni: anterior.dni !== nuevo.dni },
        });
        return nuevo;
      });
    },
  };
}
