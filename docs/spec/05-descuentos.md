# 05 — Descuentos

Solo un ADMIN crea reglas. El cajero no aplica descuentos a mano: la venta aplica la regla que corresponda.

## Modelo de la regla
- **Objetivo:** ITEM (una variante) o VENTA (el total).
- **Audiencia:** TODOS o un CLIENTE por DNI.
- **Tipo:** PORCENTAJE (1 a 100) o MONTO en céntimos.
- **Vigencia:** desde y hasta, opcionales.
- **Estado:** activa o no.

## Cálculo
1. Para cada línea de la venta se toma la mejor regla ITEM aplicable (audiencia TODOS o el cliente de la venta, vigente y activa).
2. Se suma el ahorro de esas reglas ITEM.
3. Se calcula el ahorro de la mejor regla VENTA aplicable sobre el total sin descuentos.
4. Se aplica solo la opción con mayor ahorro. Nunca se combinan ITEM y VENTA.
5. El descuento de una línea no supera su importe y el total nunca es negativo.
6. El descuento aplicado queda guardado en la venta junto con la regla que lo originó.

El PORCENTAJE es entero y se calcula sobre el importe bruto de la línea (cantidad por precio unitario) o de la venta, redondeando al céntimo más cercano; medio céntimo sube. MONTO se resta una sola vez por línea o venta, no por unidad. Si dos reglas de un mismo objetivo ahorran lo mismo sobre la misma base, gana la de menor ID. Si el ahorro ITEM total empata con VENTA, gana ITEM. No se registra como aplicado un ahorro de cero.

Los extremos de vigencia son inclusivos. La API recibe instantes ISO 8601 con zona explícita y trabaja con precisión de milisegundos. Una regla CLIENTE puede configurarse antes de la primera venta al DNI indicado. Las reglas se desactivan sin borrarlas; auditoría registra el cambio sin copiar el DNI.

## Criterios de aceptación
- **DES-01** Una regla ITEM para todos reduce el precio de esa variante en cualquier venta.
- **DES-02** Una regla ITEM para un DNI solo se aplica a ese cliente.
- **DES-03** Una regla VENTA para todos descuenta sobre el total.
- **DES-04** Con dos reglas aplicables sobre el mismo ítem, gana la de mayor ahorro y no se suman.
- **DES-05** Entre el conjunto de reglas ITEM y la mejor regla VENTA, se aplica solo la que más ahorra.
- **DES-06** Una regla fuera de vigencia o inactiva no se aplica.
- **DES-07** Un CAJERO no puede crear, editar ni aplicar manualmente descuentos.
- **DES-08** El descuento de una línea nunca supera su importe.
- **DES-09** Cambiar o desactivar una regla no altera ventas ya hechas.
- **DES-10** Crear, editar y desactivar una regla genera un evento de auditoría.
