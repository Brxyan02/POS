# 10 — Interfaz

## Principios
- Estética tecnológica, sobria y propia. Nada de aspecto genérico de plantilla.
- Primero móvil, también cómoda en PC. Español de Perú.
- Las skills `impeccable`, `design-taste-frontend` y `emil-design-eng` guían el diseño. El diseño se hace en Figma antes de implementarlo.
- Accesibilidad AA: contraste, foco visible, navegación por teclado.

## Pantallas por rol
**Todos:** inicio de sesión, perfil, caja.

**CAJERO:** Caja (estado y apertura), Venta, Historial propio.

**ADMIN:** lo anterior en modo caja, y en modo admin: Panel, Catálogo, Stock, Clientes, Descuentos, Reportes, Usuarios, Auditoría, Configuración.

## Flujo inicial
Tras el login, la primera vista es la caja. Sin sesión abierta, la única acción principal es abrirla y el acceso a Venta queda bloqueado.

## Formato por pantalla
- **Tabla** con búsqueda, orden y paginación: catálogo, stock, usuarios, ventas, auditoría, descuentos. En móvil se convierte en tarjetas.
- **Grilla de tarjetas con foto:** selección de productos en Venta y vista alterna del catálogo.
- **Panel del admin:** tarjetas con cifras clave y un gráfico simple.

## Pantalla de venta
Buscador, grilla de variantes, carrito con cantidades, DNI del cliente con su nombre cuando responde RENIEC, descuentos ya aplicados a la vista, pagos con pago mixto, comprobante.

## Criterios de aceptación
- **UI-01** El CAJERO no ve ninguna opción de administración.
- **UI-02** El interruptor de modo del ADMIN cambia de modo sin cerrar la caja.
- **UI-03** Sin caja abierta, Venta está deshabilitada y explica por qué.
- **UI-04** Toda pantalla usable con teclado y con lector de pantalla en sus acciones principales.
- **UI-05** Todas las pantallas se adaptan sin desplazamiento horizontal desde 360 px de ancho.
- **UI-06** La falta de imagen de un producto no rompe el diseño.
- **UI-07** Modo claro y oscuro con interruptor; se recuerda en el equipo y la impresión siempre sale clara.
- **UI-08** En el ingreso se elige Caja o Administrador; un CAJERO entra siempre a Caja y se le avisa si pidió Administrador.
- **UI-09** El Panel muestra las ventas de los últimos 7 días como gráfico de líneas, con los valores disponibles para lector de pantalla.
- **UI-10** El carrito se conserva al cambiar de pantalla o recargar, por usuario y en la misma pestaña; las cantidades se ajustan al stock actual. El DNI no se guarda con el carrito.
- **UI-11** La auditoría muestra los montos en soles.
