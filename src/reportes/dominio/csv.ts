export type Celda = string | number | Date | null;
export type FilaReporte = Record<string, Celda>;

export interface SeccionCsv {
  nombre: string;
  columnas: readonly string[];
  filas: readonly FilaReporte[];
}

function escapar(celda: Celda): string {
  if (typeof celda === "number") return String(celda);
  const texto = celda instanceof Date ? celda.toISOString() : celda ?? "";
  const limpio = texto.trimStart();
  const protegido = /^[=+\-@＝＋－＠]/u.test(limpio) || /^[\t\r\n]/u.test(texto)
    ? `'${limpio}` : texto;
  return `"${protegido.replaceAll('"', '""')}"`;
}

export function crearCsv(secciones: readonly SeccionCsv[]): string {
  const columnas = [...new Set(secciones.flatMap((seccion) => seccion.columnas))];
  const lineas = [["seccion", ...columnas].map(escapar).join(",")];
  for (const { nombre, filas } of secciones) {
    for (const fila of filas) {
      const valores = new Map(Object.entries(fila));
      lineas.push([nombre, ...columnas.map((columna) => valores.get(columna) ?? null)].map(escapar).join(","));
    }
  }
  return `${lineas.join("\r\n")}\r\n`;
}
