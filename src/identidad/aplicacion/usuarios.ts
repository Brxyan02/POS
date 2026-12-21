import { registrarEvento } from "../../auditoria/index.ts";
import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { conTransaccion } from "../../shared/base-datos/transaccion.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import {
  exigirAdmin,
  exigirQueQuedeUnAdmin,
  type CambiosUsuario,
  type Rol,
  type Usuario,
} from "../dominio/usuario.ts";
import * as sesiones from "../infraestructura/repositorioSesiones.ts";
import * as usuarios from "../infraestructura/repositorioUsuarios.ts";

export function crearServicioUsuarios(pool: Consultable) {
  return {
    async listar(actor: Usuario): Promise<Usuario[]> {
      exigirAdmin(actor);
      return usuarios.listar(pool);
    },

    async autorizar(actor: Usuario, datos: { correo: string; nombre: string; rol: Rol }): Promise<Usuario> {
      exigirAdmin(actor);
      return conTransaccion(pool, async (db) => {
        if (!(await usuarios.esAdminActivoBloqueando(db, actor.id))) {
          throw new ErrorDominio("PROHIBIDO", "Se requiere rol ADMIN");
        }
        const creado = await usuarios.insertar(db, datos);
        await registrarEvento(db, {
          usuarioId: actor.id,
          accion: "USUARIO_CREADO",
          entidad: "usuario",
          entidadId: creado.id,
          nuevo: { rol: creado.rol },
        });
        return creado;
      });
    },

    async modificar(actor: Usuario, id: string, cambios: CambiosUsuario): Promise<Usuario> {
      exigirAdmin(actor);
      return conTransaccion(pool, async (db) => {
        const admins = await usuarios.bloquearAdminsActivos(db);
        if (!admins.includes(actor.id)) throw new ErrorDominio("PROHIBIDO", "Se requiere rol ADMIN");
        const actual = await usuarios.buscarPorIdParaActualizar(db, id);
        if (actual === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Usuario no encontrado");
        exigirQueQuedeUnAdmin(actual, cambios, admins.length);
        const nuevo: Usuario = { ...actual, ...cambios };
        await usuarios.actualizar(db, nuevo);
        if (!nuevo.activo) await sesiones.eliminarDeUsuario(db, id);
        await registrarEvento(db, {
          usuarioId: actor.id,
          accion: "USUARIO_MODIFICADO",
          entidad: "usuario",
          entidadId: id,
          anterior: { nombre: actual.nombre, rol: actual.rol, activo: actual.activo },
          nuevo: { nombre: nuevo.nombre, rol: nuevo.rol, activo: nuevo.activo },
        });
        return nuevo;
      });
    },
  };
}

export type ServicioUsuarios = ReturnType<typeof crearServicioUsuarios>;
