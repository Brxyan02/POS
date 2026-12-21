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
- Un ADMIN puede cerrar la sesión de otro usuario indicando el efectivo contado y un motivo. Queda auditado.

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
- **CAJ-12** Un ADMIN cierra la sesión de otro usuario con motivo, y el evento de auditoría muestra quién la cerró.
- **CAJ-11** Apertura, movimientos y cierre generan eventos de auditoría.

## Contrato de implementación

- `GET /api/caja/sesiones` lista el historial visible al usuario. `GET /api/caja/sesiones/:id` devuelve el detalle y `GET /api/caja/sesiones/:id/movimientos` lista sus movimientos.
- `POST /api/caja/sesiones` recibe `montoInicial`; `POST /api/caja/sesiones/:id/movimientos` recibe `tipo`, `monto` y `motivo`; `POST /api/caja/sesiones/:id/cierre` recibe `efectivoContado` y admite `motivo`. Solo el titular abre su caja o registra movimientos manuales. Un ADMIN puede consultar sesiones ajenas y cerrarlas si indica un motivo. El cierre devuelve la sesión cerrada con su arqueo; el evento `CAJA_CERRADA` registra al actor, al titular y el motivo si lo hubo.
- Caja guarda los cobros originales por sesión y método. Una anulación no reescribe ese historial: el efectivo se resta una sola vez, como egreso en la sesión de quien anula. Los totales de tarjeta y Yape del cierre son brutos. Una anulación sin efectivo no genera un movimiento de caja.
- Ventas usa `exigirSesionCajaAbierta`, `registrarPagosVenta` y `registrarReembolsoAnulacion` con el `PoolClient` de su propia transacción. Al cobrar, primero bloquea su sesión y usa el identificador devuelto al registrar los pagos, con el monto cobrado neto de vuelto. Al anular, caja recupera el importe original en efectivo por UUID de venta y devuelve la sesión de quien anula. Ventas sigue siendo responsable del estado de la venta, de evitar una segunda anulación y de auditar ambas operaciones.
