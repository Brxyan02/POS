export interface Categoria {
  id: string;
  nombre: string;
}

export interface DatosProducto {
  categoriaId: string;
  nombre: string;
  marca: string;
  descripcion: string;
  imagen: string | null;
}

export interface Producto extends DatosProducto {
  id: string;
  activo: boolean;
}

export interface DatosVariante {
  atributos: Record<string, string>;
  precioCentimos: number;
  imagen?: string | null;
}

export interface Variante extends DatosVariante {
  imagen: string | null;
  id: string;
  productoId: string;
  sku: string;
  codigoBarras: string;
  activo: boolean;
}

export interface VarianteCatalogo extends Variante {
  productoNombre: string;
}

export interface ProductoConVariantes extends Producto {
  variantes: Variante[];
}

export function generarCodigos(correlativo: string): Pick<Variante, "sku" | "codigoBarras"> {
  const base = `20${correlativo.padStart(10, "0")}`;
  const suma = Array.from(base).reduce((total, digito, indice) => total + Number(digito) * (indice % 2 === 0 ? 1 : 3), 0);
  return {
    sku: `VAR-${correlativo.padStart(6, "0")}`,
    codigoBarras: `${base}${String((10 - (suma % 10)) % 10)}`,
  };
}
