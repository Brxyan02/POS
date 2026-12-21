# 00 — Alcance de Baratazo

## Qué es
Baratazo es un punto de venta (POS) para una tienda de electrónica en una sola sucursal: computadoras, PCs, CPU, RAM, almacenamiento, audífonos y periféricos. Funciona en navegador, en PC y celular. Referencia de uso: Loyverse.

## Qué es un POS y qué no
| Dentro de Baratazo | Fuera (es de un ERP) |
|---|---|
| Venta, cobro y comprobante interno | Facturación electrónica SUNAT |
| Stock por variante que baja al vender, ingresos y ajustes | Varios almacenes, órdenes de compra, costeo y valorización |
| Caja por cajero: apertura, movimientos, cierre y arqueo | Conciliación bancaria |
| Reportes de ventas | Contabilidad, libros, impuestos |
| Auditoría de lo que hace cada usuario | Planillas, recursos humanos |

## Roles
- **ADMIN**: gestiona catálogo, stock, usuarios, descuentos, configuración y reportes. Puede vender con un interruptor "modo caja / modo admin".
- **CAJERO**: abre su caja, vende, anula ventas y ve su historial.

## Decisiones cerradas
1. Una sola sucursal, varios trabajadores, una sesión de caja por cajero.
2. Pagos: EFECTIVO, TARJETA y YAPE. Yape es solo una etiqueta para análisis: sin QR, sin referencia, sin verificación. Se permite pago mixto.
3. Identificación del cliente solo por DNI, obligatorio en toda venta. Datos desde RENIEC mediante un servicio de terceros.
4. Si RENIEC no responde, la venta continúa con el DNI, el comprobante muestra el DNI y el nombre queda pendiente. Cuando RENIEC responde, el sistema completa el nombre en la base de datos.
5. Extranjeros y turistas sin DNI: fuera de v1.
6. Comprobante interno con IGV 18% desglosado. El precio de venta ya incluye IGV.
7. Productos con variantes. Cada variante tiene código interno (SKU) y código de barras.
8. Descuentos solo creados por ADMIN, como reglas. Nunca se acumulan: gana la más favorable al cliente.
9. Cualquier cajero puede anular una venta con motivo. La venta se conserva y muestra quién vendió y quién anuló.
10. Login con Google (correos autorizados) o con usuario y contraseña creados por un ADMIN, sin registro libre.
11. Moneda: soles. Montos en céntimos enteros. Zona horaria America/Lima. Interfaz en español.
12. Sin funcionamiento sin internet en v1.

## Fuera de v1
Escáner de código de barras (cámara o USB), número de serie por unidad, turistas y extranjeros, facturación electrónica, QR de Yape, devoluciones parciales, modo sin internet, aplicación nativa.

## Fases
1. **Núcleo:** identidad, catálogo con variantes, inventario, clientes por DNI, caja, ventas con los tres métodos de pago, comprobante interno, reporte diario.
2. **Reglas del negocio:** descuentos, auditoría completa, reportes completos.
3. **Producto:** diseño en Figma, estética tecnológica, PWA, despliegue.

## Stack
TypeScript estricto en Node 24, PostgreSQL, pnpm, Vitest. Todo corre en Docker con configuración por variables de entorno. El destino de producción (AWS Amplify u otro) se decide en la fase 3.

## Datos de prueba
`pnpm seed` crea categorías, unos 40 productos con variantes, usuarios y ventas inventadas, sin datos reales. Las imágenes viven en una carpeta ignorada por git y la interfaz usa una imagen por defecto cuando faltan.

## Contextos del dominio
`identidad`, `catalogo`, `inventario`, `clientes`, `descuentos`, `caja`, `ventas`, `auditoria`, `reportes`. Cada uno tiene su spec y no importa los detalles internos de otro.
