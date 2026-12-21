import { z } from "zod";

const texto = (maximo: number) => z.string().trim().max(maximo).refine((dato) => !dato.includes("\0"));
const nombre = texto(120).refine((dato) => dato.length > 0);

function referenciaImagen(valor: string): boolean {
  if (/^(?:\/(?!\/)|\.\/)?[\w%-][\w%./-]*$/u.test(valor)) return true;
  if (!/^https?:\/\//iu.test(valor)) return false;
  const url = URL.parse(valor);
  return url?.username === "" && url.password === "";
}

const datosProducto = z.strictObject({
  categoriaId: z.uuid(),
  nombre,
  marca: nombre,
  descripcion: texto(2000),
  imagen: texto(2048).refine(referenciaImagen).nullable(),
});

const datosVariante = z.strictObject({
  atributos: z.record(
    z.string().min(1).max(60).refine((dato) => dato.trim() === dato && !dato.includes("\0")),
    nombre,
  ).refine((datos) => Object.keys(datos).length <= 30),
  precioCentimos: z.number().int().min(1).max(2_147_483_647),
  imagen: datosProducto.shape.imagen.exactOptional(),
});

export const parametrosId = z.object({ id: z.uuid() });
export const cuerpoCategoria = z.strictObject({ nombre });
export const cuerpoProducto = datosProducto.extend({
  imagen: datosProducto.shape.imagen.default(null),
  variantes: z.array(datosVariante).min(1).max(100),
});
export const cuerpoCambiosProducto = z.strictObject({
  categoriaId: datosProducto.shape.categoriaId.exactOptional(),
  nombre: datosProducto.shape.nombre.exactOptional(),
  marca: datosProducto.shape.marca.exactOptional(),
  descripcion: datosProducto.shape.descripcion.exactOptional(),
  imagen: datosProducto.shape.imagen.exactOptional(),
  activo: z.boolean().exactOptional(),
}).refine((cambios) => Object.keys(cambios).length > 0);
export const cuerpoVariante = datosVariante.extend({ productoId: z.uuid() });
export const cuerpoCambiosVariante = z.strictObject({
  atributos: datosVariante.shape.atributos.exactOptional(),
  precioCentimos: datosVariante.shape.precioCentimos.exactOptional(),
  imagen: datosProducto.shape.imagen.exactOptional(),
  activo: z.boolean().exactOptional(),
}).refine((cambios) => Object.keys(cambios).length > 0);

const enteroConsulta = (maximo: number) => z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(1).max(maximo));
const incluirInactivos = z.enum(["true", "false"]).transform((valor) => valor === "true").default(false);
export const consultaPagina = z.strictObject({
  q: texto(120).default(""),
  pagina: enteroConsulta(100_000).default(1),
  limite: enteroConsulta(100).default(20),
});
export const consultaCatalogo = consultaPagina.extend({ incluirInactivos });
export const consultaDetalle = z.strictObject({ incluirInactivos });
