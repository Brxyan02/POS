# 03 — Inventario

Stock por variante, en una sola sucursal. No incluye compras a proveedores ni costeo.

## Modelo
- Cada variante tiene stock actual y stock mínimo.
- Todo cambio de stock es un **movimiento** con tipo (INGRESO, VENTA, ANULACION, AJUSTE), cantidad con signo, motivo, usuario y fecha.
- El stock actual es la suma de los movimientos de la variante.

## Reglas
- El stock nunca es negativo.
- Una venta descuenta stock en la misma transacción que la registra.
- Una anulación devuelve el stock en la misma transacción que la anula.
- Los ingresos y ajustes los hace un ADMIN y exigen motivo.
- Los movimientos no se editan ni se borran. Un error se corrige con otro movimiento.
- Si dos cajeros venden la última unidad a la vez, solo uno lo consigue.

## Criterios de aceptación
- **INV-01** Registrar un ingreso aumenta el stock y queda como movimiento con motivo.
- **INV-02** Vender una variante con stock suficiente lo disminuye en la cantidad vendida.
- **INV-03** Vender más unidades de las que hay es rechazado y no cambia nada.
- **INV-04** Anular una venta devuelve las unidades al stock.
- **INV-05** Un ajuste que dejaría el stock negativo es rechazado.
- **INV-06** Con dos ventas simultáneas de la última unidad, una se completa y la otra falla.
- **INV-07** Las variantes con stock igual o menor al mínimo aparecen en la lista de stock bajo.
- **INV-08** Cada movimiento muestra qué usuario lo hizo y cuándo.
- **INV-09** Un CAJERO ve el stock disponible pero no puede crear ingresos ni ajustes.
