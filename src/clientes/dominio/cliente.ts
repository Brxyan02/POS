import { ErrorDominio } from "../../shared/errores.ts";

export interface Cliente {
  dni: string;
  nombres: string | null;
  apellidos: string | null;
  estado: "VERIFICADO" | "PENDIENTE";
  ultimaConsultaEn: Date | null;
}

export function validarDni(valor: unknown): string {
  if (typeof valor !== "string" || valor.length !== 8 || /[^0-9]/.test(valor)) {
    throw new ErrorDominio("INVALIDO", "El DNI debe tener 8 dígitos");
  }
  return valor;
}
