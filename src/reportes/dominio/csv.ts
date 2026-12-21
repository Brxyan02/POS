export type Celda = string | number | Date | null;
export type FilaReporte = Record<string, Celda>;

export interface SeccionCsv {
  nombre: string;
  columnas: readonly string[];
  filas: readonly FilaReporte[];
}

const DESFASE_LIMA_MS = 5 * 3_600_000;

function enLima(fecha: Date): string {
  return new Date(fecha.getTime() - DESFASE_LIMA_MS).toISOString().replace("Z", "-05:00");
}

const MONTOS = new Set(["efectivoEsperado", "efectivoContado", "diferencia"]);
const SUFIJO = /Centimos$/u;

function esMonto(columna: string): boolean {
  return columna.endsWith("Centimos") || MONTOS.has(columna);
}

function valorCsv(columna: string, celda: Celda): string {
  return typeof celda === "number" && esMonto(columna) ? (celda / 100).toFixed(2) : escapar(celda);
}

function escapar(celda: Celda): string {
  if (typeof celda === "number") return String(celda);
  const texto = celda instanceof Date ? enLima(celda) : celda ?? "";
  const limpio = texto.trimStart();
  const protegido = /^[=+\-@＝＋－＠]/u.test(limpio) || /^[\t\r\n]/u.test(texto)
    ? `'${limpio}` : texto;
  const sinFormulas = protegido.replace(/([;\t]\s*)([=+\-@＝＋－＠])/gu, "$1'$2");
  return `"${sinFormulas.replaceAll('"', '""')}"`;
}

export function crearCsv(secciones: readonly SeccionCsv[]): string {
  const columnas = [...new Set(secciones.flatMap((seccion) => seccion.columnas))];
  const encabezados = columnas.map((columna) => columna.replace(SUFIJO, ""));
  const lineas = [["seccion", ...encabezados].map(escapar).join(",")];
  for (const { nombre, filas } of secciones) {
    for (const fila of filas) {
      const valores = new Map(Object.entries(fila));
      lineas.push([escapar(nombre), ...columnas.map((columna) => valorCsv(columna, valores.get(columna) ?? null))].join(","));
    }
  }
  return `\uFEFF${lineas.join("\r\n")}\r\n`;
}
