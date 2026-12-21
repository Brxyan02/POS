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

export function crearAutenticador(sesiones: ServicioSesiones): Autenticar {
  return async (peticion) => {
    const { sesion } = peticion.cookies;
    if (sesion === undefined) throw new ErrorDominio("NO_AUTENTICADO", "Inicia sesión");
    return { token: sesion, ...(await sesiones.obtener(sesion)) };
  };
}
