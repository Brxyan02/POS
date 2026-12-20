# 02 — Catálogo

## Modelo
- **Categoría:** nombre único.
- **Producto:** nombre, marca, categoría, descripción, imagen opcional, estado activo.
- **Variante:** producto, SKU único, código de barras único, atributos clave-valor (capacidad, velocidad, color), precio de venta en céntimos con IGV incluido, estado activo.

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
