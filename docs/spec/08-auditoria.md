# 08 — Auditoría

Registro de lo que hace cada usuario.

## Evento
Usuario, fecha y hora, acción, entidad afectada, identificador y resumen del cambio con valor anterior y nuevo cuando aplica.

## Acciones que se registran
- Ingreso y cierre de sesión.
- Alta, cambio de rol y desactivación de usuarios.
- Creación, cambio de precio y desactivación de productos y variantes.
- Ingresos y ajustes de stock.
- Creación, cambio y desactivación de reglas de descuento.
- Apertura y cierre de caja, ingresos y egresos de caja.
- Ventas y anulaciones.

## Reglas
- Los eventos solo se agregan. Nadie los edita ni los borra, ni siquiera un ADMIN.
- Un evento se guarda en la misma transacción que la acción que lo origina.
- Un evento nunca contiene credenciales, datos de tarjeta ni información innecesaria del cliente.
- Solo un ADMIN consulta la auditoría completa.

## Criterios de aceptación
- **AUD-01** Cada acción de la lista genera exactamente un evento con su usuario.
- **AUD-02** Si la acción falla y se revierte, no queda evento.
- **AUD-03** No existe ninguna operación que modifique o elimine eventos.
- **AUD-04** Un ADMIN filtra eventos por usuario, acción, entidad y rango de fechas.
- **AUD-05** Un CAJERO no accede a la auditoría.
- **AUD-06** Los eventos de cambios guardan valor anterior y nuevo.
