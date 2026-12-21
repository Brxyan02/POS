import { randomBytes } from "node:crypto";
import type pg from "pg";
import { registrarEvento } from "../../auditoria/index.ts";
import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { conTransaccion } from "../../shared/base-datos/transaccion.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import { modoEfectivo, modoInicial, type Modo, type Usuario } from "../dominio/usuario.ts";
import * as sesiones from "../infraestructura/repositorioSesiones.ts";
import * as usuarios from "../infraestructura/repositorioUsuarios.ts";

export interface PerfilGoogle {
  correo: string;
  nombre: string;
}

export interface OpcionesSesion {
  pool: Consultable;
  correoAdminInicial: string | undefined;
  minutosInactividad: number;
  ahora: () => Date;
}

const CLAVE_PRIMER_ADMIN = 4001;
const HORAS_MAXIMAS = 12;

export function crearServicioSesiones({ pool, correoAdminInicial, minutosInactividad, ahora }: OpcionesSesion) {
  const limitesEn = (instante: Date): sesiones.LimitesSesion => ({
    actividadDesde: new Date(instante.getTime() - minutosInactividad * 60_000),
    creadaDesde: new Date(instante.getTime() - HORAS_MAXIMAS * 3_600_000),
  });

  async function crearPrimerAdmin(db: pg.PoolClient, perfil: PerfilGoogle): Promise<Usuario | undefined> {
    if (correoAdminInicial?.toLowerCase() !== perfil.correo.toLowerCase()) return undefined;
    await db.query("SELECT pg_advisory_xact_lock($1)", [CLAVE_PRIMER_ADMIN]);
    if ((await usuarios.contar(db)) > 0) return usuarios.buscarPorCorreo(db, perfil.correo);
    const admin = await usuarios.insertar(db, { correo: perfil.correo, nombre: perfil.nombre, rol: "ADMIN" });
    await registrarEvento(db, {
      usuarioId: admin.id,
      accion: "USUARIO_CREADO",
      entidad: "usuario",
      entidadId: admin.id,
      nuevo: { rol: admin.rol },
    });
    return admin;
  }

  return {
    async iniciar(perfil: PerfilGoogle): Promise<{ token: string; usuario: Usuario }> {
      return conTransaccion(pool, async (db) => {
        const usuario =
          (await usuarios.buscarPorCorreoParaIngreso(db, perfil.correo)) ?? (await crearPrimerAdmin(db, perfil));
        if (usuario?.activo !== true) throw new ErrorDominio("PROHIBIDO", "Correo no autorizado");
        await sesiones.eliminarExpiradas(db, limitesEn(ahora()));
        const token = randomBytes(32).toString("base64url");
        await sesiones.crear(db, { token, usuarioId: usuario.id, modo: modoInicial(usuario.rol), ahora: ahora() });
        await registrarEvento(db, {
          usuarioId: usuario.id,
          accion: "SESION_INICIADA",
          entidad: "usuario",
          entidadId: usuario.id,
        });
        return { token, usuario };
      });
    },

    async obtener(token: string): Promise<sesiones.SesionActiva> {
      const instante = ahora();
      const sesion = await sesiones.tocarYObtener(pool, token, instante, limitesEn(instante));
      if (sesion === undefined) throw new ErrorDominio("NO_AUTENTICADO", "Sesión inexistente o expirada");
      return { usuario: sesion.usuario, modo: modoEfectivo(sesion.usuario.rol, sesion.modo) };
    },

    async cambiarModo(token: string, usuario: Usuario, modo: Modo): Promise<void> {
      if (modoEfectivo(usuario.rol, modo) !== modo) {
        throw new ErrorDominio("PROHIBIDO", "Solo un ADMIN puede usar el modo admin");
      }
      await sesiones.cambiarModo(pool, token, modo);
    },

    async cerrar(token: string, usuario: Usuario): Promise<void> {
      await conTransaccion(pool, async (db) => {
        if (!await sesiones.eliminar(db, token)) return;
        await registrarEvento(db, {
          usuarioId: usuario.id,
          accion: "SESION_CERRADA",
          entidad: "usuario",
          entidadId: usuario.id,
        });
      });
    },
  };
}

export type ServicioSesiones = ReturnType<typeof crearServicioSesiones>;
