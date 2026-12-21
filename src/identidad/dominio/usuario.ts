import { ErrorDominio } from "../../shared/errores.ts";

export const ROLES = ["ADMIN", "CAJERO"] as const;
export const MODOS = ["CAJA", "ADMIN"] as const;

export type Rol = (typeof ROLES)[number];
export type Modo = (typeof MODOS)[number];

export interface Usuario {
  id: string;
  correo: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
}

export interface CambiosUsuario {
  nombre?: string;
  rol?: Rol;
  activo?: boolean;
}

export function modoInicial(rol: Rol): Modo {
  return rol === "ADMIN" ? "ADMIN" : "CAJA";
}

export function modoEfectivo(rol: Rol, modo: Modo): Modo {
  return rol === "ADMIN" ? modo : "CAJA";
}

export function exigirAdmin(usuario: Usuario): void {
  if (usuario.rol !== "ADMIN") throw new ErrorDominio("PROHIBIDO", "Se requiere rol ADMIN");
}

export function exigirQueQuedeUnAdmin(actual: Usuario, cambios: CambiosUsuario, adminsActivos: number): void {
  const eraAdminActivo = actual.rol === "ADMIN" && actual.activo;
  const sigueSiendoAdminActivo = (cambios.rol ?? actual.rol) === "ADMIN" && (cambios.activo ?? actual.activo);
  if (eraAdminActivo && !sigueSiendoAdminActivo && adminsActivos <= 1) {
    throw new ErrorDominio("CONFLICTO", "Debe quedar al menos un ADMIN activo");
  }
}
