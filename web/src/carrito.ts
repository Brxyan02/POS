export interface Linea { varianteId: string; cantidad: number }

function esLinea(dato: unknown): dato is Linea {
  return typeof dato === "object" && dato !== null && "varianteId" in dato && "cantidad" in dato
    && typeof dato.varianteId === "string" && typeof dato.cantidad === "number"
    && Number.isSafeInteger(dato.cantidad) && dato.cantidad > 0;
}

export function leerLineas(guardado: string | null): Linea[] {
  if (guardado === null) return [];
  try {
    const dato: unknown = JSON.parse(guardado);
    return Array.isArray(dato) && dato.every(esLinea) ? dato : [];
  } catch {
    return [];
  }
}

export function recuperarItems<A extends { variante: { id: string }; disponible: number }>(
  lineas: readonly Linea[], articulos: readonly A[],
): { articulo: A; cantidad: number }[] {
  return lineas.flatMap(({ varianteId, cantidad }) => {
    const articulo = articulos.find((otro) => otro.variante.id === varianteId);
    return articulo === undefined || articulo.disponible < 1 ? [] : [{ articulo, cantidad: Math.min(cantidad, articulo.disponible) }];
  });
}
