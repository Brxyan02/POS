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
