import { useEffect, useState } from "react";

export type Rol = "ADMIN" | "CAJERO";
export type Modo = "ADMIN" | "CAJA";
export interface Usuario {
  id: string; nombre: string; correo: string | null; usuario: string | null; rol: Rol; activo: boolean; debeCambiarClave: boolean;
}
export interface Sesion { usuario: Usuario; modo: Modo }
export interface Pagina<T> { datos: T[]; hayMas: boolean }
export interface Categoria { id: string; nombre: string }
export interface Producto {
  id: string; categoriaId: string; nombre: string; marca: string; descripcion: string; imagen: string | null; activo: boolean;
}
export interface Variante {
  id: string; productoId: string; sku: string; codigoBarras: string; atributos: Record<string, string>; precioCentimos: number;
  activo: boolean; imagen: string | null;
}
export interface VarianteCatalogo extends Variante { productoNombre: string }
export interface ProductoConVariantes extends Producto { variantes: Variante[] }
export interface Stock { varianteId: string; sku: string; stockActual: number; stockMinimo: number }
export interface MovimientoStock {
  id: string; tipo: string; cantidad: number; motivo: string; usuarioId: string; ocurridoEn: string;
}
export interface Caja {
  id: string; usuarioId: string; estado: "ABIERTA" | "CERRADA"; montoInicial: number; abiertaEn: string;
  cerradaEn: string | null; efectivoContado: number | null; efectivoEsperado: number; diferencia: number | null;
  totalTarjeta: number; totalYape: number;
}
export interface MovimientoCaja { id: string; tipo: string; monto: number; motivo: string; ocurridoEn: string }
export interface Regla {
  id: string; objetivo: "ITEM" | "VENTA"; audiencia: "CLIENTE" | "TODOS"; tipo: "PORCENTAJE" | "MONTO";
  varianteId: string | null; dni: string | null; valor: number; desde: string | null; hasta: string | null; activa: boolean;
}

export type MetodoPago = "EFECTIVO" | "TARJETA" | "YAPE";
export interface Descuento { tipo: "PORCENTAJE" | "MONTO"; valor: number; descuentoCentimos: number }
export interface LineaVenta {
  varianteId: string; nombre: string; sku: string; cantidad: number; precioUnitarioCentimos: number; importeCentimos: number;
  descuento: Descuento | null;
}
export interface Cotizacion { lineas: LineaVenta[]; descuentoVenta: Descuento | null; totalCentimos: number }
export interface ResumenVenta {
  id: string; serie: string; correlativo: number; estado: "COMPLETADA" | "ANULADA"; vendedorNombre: string | null;
  anuladorNombre: string | null; ocurridaEn: string; totalCentimos: number;
}
export interface Comprobante extends Cotizacion {
  id: string; numero: string; nota: string; estado: "COMPLETADA" | "ANULADA"; vendedorNombre: string | null; ocurridaEn: string;
  baseImponibleCentimos: number; igvCentimos: number;
  cliente: { dni: string; estado: "VERIFICADO" | "PENDIENTE"; nombres?: string; apellidos?: string };
  pagos: { metodo: MetodoPago; monto: number; recibido: number | null; vuelto: number | null }[];
  anulacion: { usuarioNombre: string | null; motivo: string; ocurridaEn: string } | null;
}

export class ErrorApi extends Error {
  constructor(public estado: number, mensaje: string, public ubicacion: string | null = null) { super(mensaje); }
}

let alExpirar: (() => void) | undefined;

export function observarSesionExpirada(accion: () => void): () => void {
  alExpirar = accion;
  return () => { alExpirar = undefined; };
}

export async function api<T = unknown>(ruta: string, metodo = "GET", datos?: unknown, signal?: AbortSignal): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(ruta, {
      method: metodo, ...(signal !== undefined && { signal }),
      ...(datos !== undefined && (datos instanceof Blob
        ? { headers: { "Content-Type": datos.type }, body: datos }
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) })),
    });
  } catch {
    throw new Error("No pudimos conectar con la tienda. Revisa tu conexión.");
  }
  if (!respuesta.ok) {
    const error: unknown = await respuesta.json().catch(() => null);
    const mensaje = typeof error === "object" && error !== null && "mensaje" in error && typeof error.mensaje === "string"
      ? error.mensaje : "No se pudo completar la solicitud.";
    if (respuesta.status === 401 && (ruta !== "/api/sesion" || metodo !== "GET")) alExpirar?.();
    throw new ErrorApi(respuesta.status, mensaje, respuesta.headers.get("location"));
  }
  return (respuesta.status === 204 ? undefined : await respuesta.json()) as T;
}

type Resultado<T> = { datos: T; error?: never } | { datos?: never; error: string } | { datos?: never; error?: never };

export function mensajeError(error: unknown): string {
  return error instanceof Error ? error.message : "Ocurrió un error inesperado.";
}

export function useDatos<T>(ruta: string, revision = 0): Resultado<T> {
  const [carga, cambiar] = useState<{ ruta: string; revision: number; resultado: Resultado<T> }>();
  useEffect(() => {
    const control = new AbortController();
    const resolver = (resultado: Resultado<T>) => {
      if (!control.signal.aborted) cambiar({ ruta, revision, resultado });
    };
    void api<T>(ruta, "GET", undefined, control.signal).then(
      (datos) => { resolver({ datos }); },
      (error: unknown) => { resolver({ error: mensajeError(error) }); },
    );
    return () => { control.abort(); };
  }, [ruta, revision]);
  return carga?.ruta === ruta ? carga.resultado : {};
}

export async function todas<T>(ruta: string, signal: AbortSignal): Promise<T[]> {
  const filas: T[] = [];
  let pagina = 1;
  let hayMas = true;
  while (hayMas) {
    const resultado = await api<Pagina<T>>(`${ruta}${ruta.includes("?") ? "&" : "?"}limite=100&pagina=${String(pagina)}`, "GET", undefined, signal);
    filas.push(...resultado.datos);
    hayMas = resultado.hayMas;
    pagina += 1;
  }
  return filas;
}

export function useColeccion<T>(ruta: string, revision = 0): Resultado<T[]> {
  const [carga, cambiar] = useState<{ ruta: string; revision: number; resultado: Resultado<T[]> }>();
  useEffect(() => {
    const control = new AbortController();
    const resolver = (resultado: Resultado<T[]>) => {
      if (!control.signal.aborted) cambiar({ ruta, revision, resultado });
    };
    void todas<T>(ruta, control.signal).then(
      (datos) => { resolver({ datos }); },
      (error: unknown) => { resolver({ error: mensajeError(error) }); },
    );
    return () => { control.abort(); };
  }, [ruta, revision]);
  return carga?.ruta === ruta ? carga.resultado : {};
}

export async function subirImagen(imagen: Blob): Promise<string> {
  try {
    return (await api<{ ruta: string }>("/api/imagenes", "POST", imagen)).ruta;
  } catch (error) {
    if (error instanceof ErrorApi && (error.estado === 400 || error.estado === 413)) {
      throw new ErrorApi(error.estado, "No se pudo subir la foto. Usa JPG, PNG o WebP.");
    }
    throw error;
  }
}
