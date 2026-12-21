import { ErrorDominio } from "../../shared/errores.ts";

export const OBJETIVOS = ["ITEM", "VENTA"] as const;
export const AUDIENCIAS = ["TODOS", "CLIENTE"] as const;
export const TIPOS = ["PORCENTAJE", "MONTO"] as const;
export const VALOR_MAXIMO = 2_147_483_647;

export interface DatosReglaDescuento {
  objetivo: (typeof OBJETIVOS)[number];
  varianteId: string | null;
  audiencia: (typeof AUDIENCIAS)[number];
  dni: string | null;
  tipo: (typeof TIPOS)[number];
  valor: number;
  desde: Date | null;
  hasta: Date | null;
  activa: boolean;
}

export interface ReglaDescuento extends DatosReglaDescuento {
  id: string;
}

export function validarRegla(regla: DatosReglaDescuento): void {
  if ((regla.objetivo === "ITEM") !== (regla.varianteId !== null)) {
    throw new ErrorDominio("INVALIDO", "Solo las reglas ITEM indican una variante");
  }
  if ((regla.audiencia === "CLIENTE") !== (regla.dni !== null)) {
    throw new ErrorDominio("INVALIDO", "Solo las reglas CLIENTE indican un DNI");
  }
  const maximo = regla.tipo === "PORCENTAJE" ? 100 : VALOR_MAXIMO;
  if (!Number.isInteger(regla.valor) || regla.valor < 1 || regla.valor > maximo) {
    throw new ErrorDominio("INVALIDO", "Valor de descuento fuera de rango");
  }
  if (regla.desde !== null && regla.hasta !== null && regla.desde > regla.hasta) {
    throw new ErrorDominio("INVALIDO", "El inicio de vigencia no puede ser posterior al fin");
  }
}
