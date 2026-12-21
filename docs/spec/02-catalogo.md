# 02 — Catálogo

## Modelo
- **Categoría:** nombre único.
- **Producto:** nombre, marca, categoría, descripción, imagen opcional, estado activo.
- **Variante:** producto, imagen propia opcional (si falta se usa la del producto), SKU único, código de barras único, atributos clave-valor (capacidad, velocidad, color), precio de venta en céntimos con IGV incluido, estado activo.

## Reglas
- Un producto tiene al menos una variante.
- El SKU lo asigna el sistema con un formato legible y no se reutiliza.
- El código de barras es EAN-13 de uso interno, generado por el sistema, con dígito verificador válido.
- El precio es un entero en céntimos mayor que cero.
- Los productos y variantes no se borran: se desactivan. Una variante desactivada no aparece en la venta pero sí en el historial.
- Solo un ADMIN modifica el catálogo.
- Cambiar un precio no altera ventas ya hechas, porque la línea de venta guarda su propio precio.

## Criterios de aceptación
- **CAT-01** Un ADMIN crea un producto con sus variantes y cada variante recibe SKU y código de barras únicos.
- **CAT-02** No se puede crear un producto sin variantes.
- **CAT-03** El código de barras generado pasa la validación del dígito verificador EAN-13.
- **CAT-04** Un precio igual o menor que cero es rechazado.
- **CAT-05** Desactivar una variante la oculta de la pantalla de venta y la mantiene en reportes e historial.
- **CAT-06** Un CAJERO puede consultar el catálogo pero no modificarlo.
- **CAT-07** La búsqueda encuentra por nombre, marca, SKU o código de barras.
- **CAT-08** Cambiar el precio de una variante genera un evento de auditoría con el valor anterior y el nuevo.
- **CAT-09** La imagen es opcional y, si falta, la interfaz muestra una imagen por defecto.

- **CAT-10** Un ADMIN sube una foto y solo con sesión se puede leer.
- **CAT-11** Se rechaza un archivo que no sea imagen del tipo declarado, uno de más de 512 KB y la subida de un CAJERO.
- **CAT-12** Una variante puede tener foto propia; cambiarla genera un evento de auditoría.

## API
- `/api/categorias`, `/api/productos` y `/api/variantes` admiten lectura de colección y por ID. Los listados reciben `q`, `pagina` (desde 1) y `limite` (20 por defecto, máximo 100), y devuelven `{ datos, pagina, limite, hayMas }`. La búsqueda es por subcadena y no distingue mayúsculas.
- Un ADMIN puede crear con `POST` y editar con `PATCH /:id`. Al crear un producto se envían sus variantes iniciales; para agregar una luego se usa `POST /api/variantes` con `productoId`. Los códigos no se pueden editar y no hay rutas de borrado.
- Productos y variantes se consultan activos por defecto. Desactivar un producto oculta todas sus variantes sin cambiar el estado individual de cada una. Para gestión, un ADMIN puede usar `incluirInactivos=true`. El detalle de producto incluye sus variantes visibles.
- `imagen` acepta una URL HTTP(S) o una ruta. Un ADMIN sube archivos con `POST /api/imagenes` (cuerpo binario, JPG, PNG o WebP de hasta 512 KB) y recibe la ruta; la pantalla reduce la foto a 600 px antes de enviarla. Las imágenes se guardan en la base de datos y solo se leen con sesión. Si no hay imagen se devuelve `null` y la interfaz usa su imagen por defecto.
- `obtenerVariantes(db, ids)` incluye registros inactivos para uso interno. Su campo `activo` requiere que tanto la variante como su producto estén activos; los IDs inexistentes se omiten.
