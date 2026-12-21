# 07 — Ventas

`Venta` es el agregado raíz del contexto.

## Modelo
- **Venta:** serie y correlativo, estado COMPLETADA o ANULADA, cliente (DNI), vendedor, sesión de caja, fecha, total, base imponible, IGV.
- **Línea:** variante, nombre y SKU al momento de la venta, cantidad, precio unitario, descuento aplicado, importe.
- **Pago:** método (EFECTIVO, TARJETA, YAPE) y monto. En efectivo se guarda además lo recibido y el vuelto.
- **Anulación:** usuario que anula, sesión de quien anula, motivo, fecha.

## Reglas
- Una venta tiene al menos una línea y al menos un pago. Cada variante aparece en una sola línea.
- Si los descuentos dejan el total en cero, se registra un único pago en EFECTIVO de cero.
- La suma de pagos es igual al total. En efectivo puede recibirse más y se calcula el vuelto.
- El precio incluye IGV. `base = round(total * 100 / 118)` e `igv = total − base`.
- La serie interna es `I001` y el correlativo es consecutivo y sin saltos.
- Registrar la venta, descontar stock y aplicar descuentos ocurre en una sola transacción.
- Una venta completada no se edita. Solo puede anularse, una vez, con motivo.
- Anular exige que quien anula tenga sesión de caja abierta.
- La venta anulada muestra quién la hizo y quién la anuló, con el motivo.
- El comprobante interno indica que no tiene validez tributaria.
- Si el cliente está PENDIENTE, el comprobante muestra el DNI y no el nombre.

## Criterios de aceptación
- **VEN-01** Una venta válida queda COMPLETADA, descuenta el stock y recibe el siguiente correlativo.
- **VEN-02** Una venta sin líneas, sin pagos o con pagos que no suman el total es rechazada.
- **VEN-03** Un pago en efectivo mayor que lo adeudado calcula el vuelto correctamente.
- **VEN-04** El pago mixto en efectivo, tarjeta y Yape se registra con cada monto.
- **VEN-05** La base imponible y el IGV cuadran con el total, con redondeo en céntimos.
- **VEN-06** Los correlativos no se repiten ni tienen saltos aunque haya ventas simultáneas.
- **VEN-07** Si falla el descuento de stock, no se crea la venta ni se gasta correlativo.
- **VEN-08** Anular una venta completada la marca ANULADA, devuelve el stock y guarda motivo y usuario.
- **VEN-09** Anular una venta ya anulada es rechazado.
- **VEN-10** Anular sin sesión de caja abierta es rechazado.
- **VEN-11** Una venta anulada por otro cajero muestra a ambos usuarios en su detalle.
- **VEN-12** El precio y el nombre de una línea no cambian aunque el catálogo cambie después.
- **VEN-13** Un CAJERO ve solo su historial. Un ADMIN ve todas las ventas.
- **VEN-14** Venta, anulación y descuentos aplicados generan eventos de auditoría.
- **VEN-15** Antes de cobrar se ve el total con los descuentos vigentes, sin registrar nada.

## Contrato HTTP

Todas las rutas requieren una sesión autenticada. Los montos son céntimos enteros, los identificadores son UUID y `ocurridaEn` es una fecha ISO 8601.

| Ruta | Entrada | Respuesta |
|---|---|---|
| `POST /api/ventas` | `{ dni, lineas: [{ varianteId, cantidad }], pagos: [{ metodo, monto, recibido? }], solicitudId? }` | `201` con el detalle de la venta y `Location: /api/ventas/:id`. Puede incluir `aviso: "DNI_NO_RECONOCIDO"`. |
| `POST /api/ventas/cotizacion` | `{ dni, lineas: [{ varianteId, cantidad }] }` | `200`, `{ lineas, descuentoVenta, totalCentimos }` con los descuentos vigentes. No registra la venta ni mueve stock o caja. Exige modo CAJA. |
| `GET /api/ventas` | Consulta opcional `pagina` (1), `limite` (20; máximo 100) y `dni`. | `200`, `{ datos: ResumenVenta[], pagina, limite, hayMas }`, del correlativo más reciente al más antiguo. Incluye ambos estados. |
| `GET /api/ventas/:id` | Identificador de venta. | `200` con el detalle. |
| `GET /api/ventas/:id/comprobante` | Identificador de venta. | `200` con el detalle, `numero` (por ejemplo `I001-1`) y `nota` de falta de validez tributaria. |
| `POST /api/ventas/:id/anulacion` | `{ motivo }` (1 a 240 caracteres, sin contar espacios externos). | `200`, `{ id, estado: "ANULADA", anulacion, reembolsoEfectivo }`. No devuelve los datos del cliente. |

`ResumenVenta` contiene `vendedorNombre`, `anuladorNombre` (o `null`), `id`, `serie`, `correlativo`, `estado`, `vendedorId`, `sesionCajaId`, `ocurridaEn`, `totalCentimos`, `baseImponibleCentimos` e `igvCentimos`. El detalle y el comprobante incluyen `vendedorNombre`, `anulacion.usuarioNombre` y agregan:

- `cliente`: `{ dni, estado }` y, si está VERIFICADO, `nombres` y `apellidos`.
- `lineas`: `[{ varianteId, nombre, sku, cantidad, precioUnitarioCentimos, importeCentimos, descuento }]`. El importe de línea incluye el descuento ITEM; un descuento de VENTA no se reparte entre líneas.
- `pagos`: `[{ metodo, monto, recibido, vuelto }]` en el orden enviado; `recibido` y `vuelto` son `null` para TARJETA y YAPE. `monto` es lo imputado al total, no el efectivo entregado. En EFECTIVO, si se omite `recibido`, se toma como igual a `monto`.
- `descuentoVenta`: `null` o `{ reglaId, tipo, valor, descuentoCentimos }`, el mismo formato que `descuento` de cada línea.
- `anulacion`: `null` o `{ usuarioId, sesionCajaId, motivo, ocurridaEn }`.

Se admiten hasta 100 líneas y 20 pagos. `solicitudId` es opcional; el cliente puede conservar un UUID por intento lógico de cobro. Reutilizarlo para un cobro ya registrado por el mismo vendedor devuelve `409` con la cabecera `Location` de la venta existente, no un nuevo cobro. Si no se recibe respuesta, se debe conservar el identificador al reintentar. ADMIN cambia a modo CAJA para cobrar. Las lecturas solo muestran ventas propias a un CAJERO, pero se permite anular una venta ajena por su identificador con caja abierta y efectivo suficiente para el reintegro.

Errores de dominio: `{ codigo, mensaje }`. Un cuerpo o una consulta inválida devuelve `400`; falta de sesión autenticada, `401`; no estar en modo CAJA para cobrar, `403`; venta ajena fuera del alcance de lectura o variante inexistente, `404`; y conflictos de caja, stock, disponibilidad, anulación o duplicado, `409`.
