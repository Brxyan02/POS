# Baratazo web

## Demo local

1. Desde la raíz del repositorio: `pnpm install`, `pnpm env:init` una sola vez y `pnpm db:up`.
2. Ejecuta `pnpm demo` y abre [http://127.0.0.1:4177](http://127.0.0.1:4177). Si necesitas otro puerto, por ejemplo `DEMO_PORT=4178 pnpm demo`.
3. Pulsa **Continuar con Google** y elige **Admin de demo** o **Cajero de demo**. No necesitas una cuenta Google ni acceso a RENIEC.

La demo compila la interfaz y usa su propia base local, `pos_test_demo`. Crea datos ficticios de catálogo y stock; los cambios que hagas se conservan entre ejecuciones. El modo admin muestra el catálogo, el stock, las reglas de descuento y los usuarios. Cambiar de modo no cierra la caja.

## Despliegue

Ejecuta `pnpm build:web` antes de `pnpm start`. Fastify sirve `web/dist` y la API en el mismo origen. Configura Google y una URL pública según el entorno del servidor; el proveedor de demo no se incluye en ese arranque.

Venta, Historial de ventas y Reportes están marcados como **Pronto** y no llaman a APIs de ventas. El Historial de caja sí está disponible; la API actual permite consultar cajas ajenas como administrador, pero solo el titular puede escribir o cerrar su sesión.
