import { z } from "zod";

const formatoLima = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit",
});

export function fechaLima(instante: Date): string {
  return formatoLima.format(instante);
}

export function desplazarFecha(fecha: string, dias: number): string {
  const instante = new Date(`${fecha}T00:00:00Z`);
  instante.setUTCDate(instante.getUTCDate() + dias);
  return instante.toISOString().slice(0, 10);
}

export function diasEntre(desde: string, hasta: string): number {
  return (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000;
}

export const fechaCalendario = z.string().regex(/^(?!0000)\d{4}-\d{2}-\d{2}$/u).refine((fecha) => {
  const instante = new Date(`${fecha}T00:00:00Z`);
  return Number.isFinite(instante.getTime()) && instante.toISOString().slice(0, 10) === fecha;
});

export const camposRango = { desde: fechaCalendario.optional(), hasta: fechaCalendario.optional() };

export interface RangoFechas {
  desde?: string | undefined;
  hasta?: string | undefined;
}

export function ordenado({ desde, hasta }: RangoFechas): boolean {
  return desde === undefined || hasta === undefined || desde <= hasta;
}
