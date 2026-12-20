# 06 — Caja

Una sesión de caja por cajero. Pueden existir varias abiertas a la vez, una por usuario.

## Modelo
- **Sesión de caja:** usuario, estado ABIERTA o CERRADA, monto inicial, fecha de apertura y de cierre.
- **Movimiento de caja:** INGRESO o EGRESO manual, monto, motivo, fecha.
- Al cierre: efectivo contado, efectivo esperado y diferencia.

## Efectivo esperado
`monto inicial + pagos en efectivo de ventas completadas + ingresos − egresos − reembolsos en efectivo por anulaciones hechas en esta sesión`

Tarjeta y Yape se informan en el cierre por separado y no entran en el efectivo esperado.

## Reglas
- Un usuario tiene como máximo una sesión abierta.
- No se vende sin sesión abierta.
- El monto inicial no puede ser negativo.
- Los egresos exigen motivo y no pueden superar el efectivo disponible en la sesión.
- Una sesión cerrada no se modifica ni se reabre. Un error se corrige con un movimiento en la sesión siguiente.
- El reembolso de una anulación en efectivo sale de la sesión de quien anula, aunque la venta sea de otra sesión.
- Un ADMIN ve todas las sesiones. Un CAJERO ve solo las suyas.

## Criterios de aceptación
- **CAJ-01** Un cajero abre su caja con un monto inicial válido y queda con una sesión ABIERTA.
- **CAJ-02** Abrir una segunda sesión con una ya abierta es rechazado.
- **CAJ-03** Intentar vender sin sesión abierta es rechazado.
- **CAJ-04** El efectivo esperado coincide con la fórmula en cualquier combinación de ventas, ingresos, egresos y anulaciones.
- **CAJ-05** El cierre guarda el efectivo contado y la diferencia con el esperado.
- **CAJ-06** Una sesión cerrada rechaza ventas, movimientos y cualquier cambio.
- **CAJ-07** Un egreso mayor que el efectivo disponible es rechazado.
- **CAJ-08** Anular en efectivo una venta de otra sesión crea un egreso en la sesión de quien anula.
- **CAJ-09** El cierre muestra los totales de tarjeta y Yape por separado.
- **CAJ-10** Un CAJERO no ve las sesiones de otros. Un ADMIN las ve todas.
- **CAJ-11** Apertura, movimientos y cierre generan eventos de auditoría.
