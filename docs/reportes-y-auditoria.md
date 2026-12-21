# Reportes y auditoría

Todos los endpoints de esta página son `GET` para el rol ADMIN, en cualquier modo. Los cajeros mantienen su historial propio en `GET /api/ventas`.

## Reportes: `/api/reportes`

| Ruta | Parámetros | JSON |
|---|---|---|
| `/resumen-dia` | `fecha` (hoy por defecto) | `{ fecha, ventas, totalCentimos, ticketPromedioCentimos, pagos, anulaciones }` |
| `/ventas-por-dia` | `desde`, `hasta` | `{ datos: [{ fecha, ventas, totalCentimos }], anulaciones }`, con días vacíos incluidos |
| `/ventas-por-cajero` | `desde`, `hasta` | `{ datos: [{ vendedorId, vendedorNombre, ventas, totalCentimos }], anulaciones }` |
| `/ventas-por-producto` | `desde`, `hasta` | `{ datos: [{ productoId, nombre, unidades, totalCentimos }], anulaciones }` |
| `/ventas-por-variante` | `desde`, `hasta` | `{ datos: [{ productoId, nombre, varianteId, sku, unidades, totalCentimos }], anulaciones }` |
| `/ventas-por-metodo-pago` | `desde`, `hasta` | `{ datos: [{ metodo, totalCentimos }], anulaciones }`; mismas filas que `pagos` del resumen |
| `/cuadre-caja` | `desde`, `hasta` opcionales | `{ datos: [{ sesionCajaId, usuarioId, usuarioNombre, abiertaEn, cerradaEn, efectivoEsperado, efectivoContado, diferencia }] }` |
| `/stock-bajo` | — | `{ datos: [{ productoId, nombre, varianteId, sku, stockActual, stockMinimo }] }` |
| `/historial-cliente` | `dni` obligatorio, `desde`, `hasta` opcionales | `{ datos: [{ ventaId, serie, correlativo, vendedorId, vendidaEn, totalCentimos }], anulaciones }` |
| `/panel` | — | `{ fecha, ventasHoy, totalHoyCentimos, ticketPromedioHoyCentimos, anulacionesHoy, variantesStockBajo, ventasPorDia }`; gráfico de los últimos siete días, incluido hoy |

`fecha`, `desde` y `hasta` usan `YYYY-MM-DD` en America/Lima. Los límites incluyen ambos días. Para los listados `ventas-por-*`, sin fechas se usa hoy; con un solo límite se consulta ese día. El rango máximo es de 366 días para esos listados y se admiten hasta 10 000 filas por sección de reporte, tanto en JSON como en CSV. Historial y cuadre admiten límites independientes y no filtran por fecha si se omiten ambos. El cuadre filtra por fecha de cierre y conserva los saldos registrados; no recalcula el arqueo a partir de los reportes de ventas.

Las ventas se seleccionan por fecha de venta. Las anuladas quedan fuera de los totales y se muestran en `anulaciones`, con las mismas columnas de la venta del historial más `anuladaEn`, `anuladorId` y `motivo`. `anulacionesHoy` cuenta las anulaciones realizadas hoy, aunque la venta original sea de otro día. Los pagos mixtos se suman por método, sin incluir vuelto. El ticket promedio se redondea al céntimo. El descuento global de una venta se distribuye proporcionalmente entre sus líneas por orden, con redondeo acumulado para reconciliar el total.

Todos los reportes salvo el panel aceptan `formato=csv`. El archivo UTF-8 tiene una única cabecera y una columna `seccion`: `datos`, `anulaciones`, `resumen` o `pagos`, según el reporte. El texto con apariencia de fórmula se exporta como texto literal.

## Auditoría: `/api/auditoria`

Filtros opcionales: `usuarioId` (UUID), `accion` (por ejemplo `SESION_INICIADA`), `entidad` (por ejemplo `usuario`), `desde` y `hasta` (límites independientes, inclusivos en America/Lima). Paginación: `pagina` desde 1 y `limite` entre 1 y 100, con valores por defecto 1 y 20. Los filtros se combinan y el orden es del evento más reciente al más antiguo.

La respuesta es `{ datos, pagina, limite, hayMas }`. Cada evento contiene `id` (cadena decimal), `usuarioId`, `usuarioNombre`, `accion`, `entidad`, `entidadId`, `ocurridoEn`, `anterior` y `nuevo`; los dos últimos admiten `null`. La API omite los motivos libres, las descripciones y las URL de imágenes del evento. No hay operaciones para editar o eliminar eventos.

## Datos de demostración

Tras migrar una base vacía de demostración, ejecuta `pnpm seed` con `SEED_DATABASE_URL` apuntando explícitamente a ella. El nombre debe ser `pos_demo`, `pos_test` o una variante con sufijo como `pos_test_reportes`. No usa `DATABASE_URL` ni carga archivos de configuración. El seed se niega a correr en producción o con productos, ventas o usuarios preexistentes. Crea ocho categorías, 40 productos, 80 variantes con stock, tres usuarios `.test` y 12 ventas ficticias, una anulada. Define `SEED_ADMIN_EMAIL` con tu correo de Google para poder entrar como ADMIN; sin esa variable el admin es ficticio y no puede ingresar. Los cajeros son siempre ficticios. No llama a RENIEC ni descarga imágenes. Si falla una operación, se revierte toda la carga.
