import type { FastifyRequest } from "fastify";
import { ErrorDominio } from "../../shared/errores.ts";
import type { ServicioSesiones } from "../aplicacion/sesiones.ts";
import type { Modo, Usuario } from "../dominio/usuario.ts";

export interface SesionAutenticada {
  token: string;
  usuario: Usuario;
  modo: Modo;
}

export type Autenticar = (peticion: FastifyRequest) => Promise<SesionAutenticada>;

export function crearAutenticador(sesiones: ServicioSesiones): { autenticar: Autenticar; autenticarPendiente: Autenticar } {
  const autenticarPendiente: Autenticar = async (peticion) => {
    const { sesion } = peticion.cookies;
    if (sesion === undefined) throw new ErrorDominio("NO_AUTENTICADO", "Inicia sesión");
    return { token: sesion, ...(await sesiones.obtener(sesion)) };
  };
  const autenticar: Autenticar = async (peticion) => {
    const sesion = await autenticarPendiente(peticion);
    if (sesion.usuario.debeCambiarClave) throw new ErrorDominio("PROHIBIDO", "Primero cambia tu contraseña temporal");
    return sesion;
  };
  return { autenticar, autenticarPendiente };
}
