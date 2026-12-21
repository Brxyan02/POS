# Baratazo web

## Demo local

1. Desde la raíz del repositorio: `pnpm install`, `pnpm env:init` una sola vez y `pnpm db:up`.
2. Ejecuta `pnpm demo` y abre [http://127.0.0.1:4177](http://127.0.0.1:4177). Si necesitas otro puerto, por ejemplo `DEMO_PORT=4178 pnpm demo`.
3. Pulsa **Continuar con Google** y elige **Admin de demo** o **Cajero de demo**. No necesitas una cuenta Google ni acceso a RENIEC.

La demo compila la interfaz y usa su propia base local, `pos_test_demo`. Crea datos ficticios de catálogo, stock y ventas; los cambios que hagas se conservan entre ejecuciones. El modo admin muestra el catálogo, el stock, las reglas de descuento y los usuarios. Cambiar de modo no cierra la caja.

## Despliegue

Ejecuta `pnpm build:web` antes de `pnpm start`. Fastify sirve `web/dist` y la API en el mismo origen. Configura Google y una URL pública según el entorno del servidor; el proveedor de demo no se incluye en ese arranque.

Venta exige una caja abierta propia. El total con descuentos se cotiza al escribir el DNI y el comprobante se imprime con el diálogo del navegador. Un administrador puede cerrar la caja de otra persona desde el detalle de la sesión, con un motivo.
