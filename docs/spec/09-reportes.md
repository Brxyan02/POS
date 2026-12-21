# 09 — Reportes

Solo lectura, para ADMIN. Excluyen ventas anuladas de los totales y las muestran aparte.

## Lista
1. **Resumen del día:** ventas, ticket promedio, total por método de pago, anulaciones.
2. **Ventas por rango de fechas:** por día.
3. **Ventas por cajero.**
4. **Ventas por producto y por variante:** unidades e importe.
5. **Ventas por método de pago.**
6. **Cuadre de caja:** por sesión, con esperado, contado y diferencia.
7. **Stock bajo.**
8. **Historial de compras de un cliente por DNI.**

## Criterios de aceptación
- **REP-01** Cada total del resumen coincide con la suma de las ventas completadas del periodo.
- **REP-02** Las ventas anuladas no suman a los totales y se listan en su propia sección.
- **REP-03** Los rangos de fechas usan la zona horaria America/Lima.
- **REP-04** El cuadre de caja coincide con el cierre de cada sesión.
- **REP-05** Un CAJERO no accede a los reportes, salvo su propio historial de ventas.
- **REP-06** Los reportes se pueden exportar a CSV.
- **REP-07** En el CSV los montos van en soles con dos decimales.
