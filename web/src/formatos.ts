const moneda = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" });
const calendario = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", dateStyle: "short", timeStyle: "short",
});
const relojLima = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
  minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23",
});

export const soles = (valor: number | null) => valor === null ? "—" : moneda.format(valor / 100);
const MONTOS = new Set(["monto", "montoInicial", "efectivoEsperado", "efectivoContado", "diferencia", "reembolsoEfectivo"]);

export function cambioLegible(clave: string, valor: unknown, valores: Record<string, unknown>): [string, unknown] {
  const nombre = clave.replace(/Centimos$/u, "");
  const esMonto = nombre !== clave || MONTOS.has(clave) || (clave === "valor" && valores.tipo !== "PORCENTAJE");
  return [nombre, esMonto && typeof valor === "number" ? soles(valor) : valor];
}

export const fecha = (valor: string | null) => valor === null ? "—" : calendario.format(new Date(valor));

export const hoyLima = (diasAtras = 0) => horaLima(new Date(Date.now() - diasAtras * 86_400_000).toISOString()).slice(0, 10);
export const nombreMetodo = (metodo: string) => metodo === "EFECTIVO" ? "Efectivo" : metodo === "TARJETA" ? "Tarjeta" : "Yape";

export function aCentimos(valor: string, minimo = 0, maximo = Number.MAX_SAFE_INTEGER): number {
  const [soles = "", decimales = "", ...resto] = valor.trim().replace(",", ".").split(".");
  if (!/^\d+$/u.test(soles) || (decimales !== "" && !/^\d{1,2}$/u.test(decimales)) || resto.length !== 0 || valor.trim().endsWith(".") || valor.trim().endsWith(",")) {
    throw new Error("Ingresa un monto en soles con hasta dos decimales.");
  }
  const monto = Number(soles) * 100 + Number(decimales.padEnd(2, "0"));
  if (!Number.isSafeInteger(monto) || monto < minimo || monto > maximo) throw new Error("El monto está fuera del rango permitido.");
  return monto;
}

export function horaLima(valor: string | null): string {
  if (valor === null) return "";
  const partes = new Map(relojLima.formatToParts(new Date(valor)).map(({ type, value }) => [type, value]));
  const obtener = (tipo: Intl.DateTimeFormatPartTypes) => partes.get(tipo) ?? "";
  return `${obtener("year")}-${obtener("month")}-${obtener("day")}T${obtener("hour")}:${obtener("minute")}:${obtener("second")}.${obtener("fractionalSecond")}`;
}

export function desdeHoraLima(valor: string): string | null {
  if (valor === "") return null;
  const minutos = valor.slice(0, 16);
  const segundos = valor.slice(17) || "00";
  const [segundo = "00", milisegundo = ""] = segundos.split(".");
  return `${minutos}:${segundo}.${milisegundo.padEnd(3, "0")}-05:00`;
}
