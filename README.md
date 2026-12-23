# Baratazo

Punto de venta para una tienda de electrónica de una sola sucursal. Es un proyecto de portafolio, construido primero desde la especificación (`docs/spec/`) y con diseño guiado por el dominio.

Permite abrir caja, vender con pago mixto (efectivo, tarjeta y Yape), identificar al cliente por DNI, aplicar descuentos, anular con motivo, cuadrar la caja, administrar catálogo, stock, descuentos y usuarios, y revisar reportes y auditoría. El dinero se guarda en céntimos enteros y las fechas se interpretan en America/Lima.

## Video de demostración

https://github.com/user-attachments/assets/c7cc29ee-b151-4d51-b3cf-2250eb8ae039

Dura 2 min 37 s y no tiene audio. Si no se reproduce aquí, el mismo archivo está en [`docs/video/baratazo-demo.mp4`](docs/video/baratazo-demo.mp4). El recorrido muestra:

1. Ingreso con usuario y contraseña, y apertura de caja con un monto inicial.
2. Una consulta del stock antes de vender.
3. Una venta de tres artículos con un cliente identificado por DNI, el cobro en efectivo y el comprobante.
4. Qué cambió después: historial, panel del día, stock, compras del cliente, reportes y auditoría.
5. El mismo flujo en pantalla de celular y el modo oscuro.

El video se grabó con datos de prueba, sobre una copia de la base local y con un DNI ficticio.

## Galería

![Presentación automática con 23 pantallas de la aplicación: ingreso, caja, venta, pago mixto, comprobante, historial, anulación, cierre de caja, panel, catálogo, stock, clientes, descuentos, reportes, usuarios, auditoría y modo oscuro](docs/img/galeria.webp)

La presentación pasa sola por 23 pantallas. Cada una se explica con más detalle en el recorrido de abajo.

## Stack

- TypeScript estricto sobre Node 24
- Fastify y Zod en la API
- PostgreSQL con SQL directo (`pg`) y migraciones numeradas
- React y Vite en la interfaz, sin biblioteca de componentes
- pnpm, Vitest, ESLint, secretlint y lefthook

## Arquitectura

Cada contexto del negocio es una carpeta en `src/`, con `dominio/`, `aplicacion/` e `infraestructura/`. El dominio no importa infraestructura y un contexto solo usa a otro a través de su `index.ts`.

| Contexto | Responsabilidad |
|---|---|
| `identidad` | Ingreso con Google o con usuario y contraseña temporal creada por un admin, roles, sesiones y modo caja o admin |
| `catalogo` | Categorías, productos, variantes y fotos subidas desde el equipo |
| `inventario` | Stock y sus movimientos |
| `clientes` | Clientes por DNI y consulta a RENIEC |
| `descuentos` | Reglas no acumulables |
| `caja` | Sesiones, movimientos y arqueo |
| `ventas` | `Venta` como agregado raíz: cotización, cobro, comprobante y anulación |
| `auditoria` | Eventos de solo inserción |
| `reportes` | Consultas de lectura y exportación CSV |

Cobrar una venta registra líneas, pagos, stock, caja y auditoría en una sola transacción. Fastify sirve la API y la interfaz compilada desde el mismo origen.

## Demo local

Requiere Node 24, pnpm y Docker. No necesita cuenta de Google ni acceso a RENIEC.

```sh
pnpm install
pnpm env:init
pnpm db:up
pnpm demo
```

Abre <http://127.0.0.1:4177>, pulsa **Continuar con Google** y elige **Admin de demo** o **Cajero de demo**. Para usar otro puerto: `DEMO_PORT=4188 pnpm demo`.

La demo usa su propia base local, `pos_test_demo`, con catálogo, stock y algunas ventas de días anteriores, una de ellas anulada. Los cambios se conservan entre ejecuciones y las ventas de ejemplo solo se crean si la base no tiene ninguna. El ingreso y los nombres de los clientes son simulados.

## Recorrido por la aplicación

El **modo caja** es para la operación diaria y el **modo admin** para administrar. Un administrador puede cambiar de uno a otro sin cerrar la caja ni la sesión.

### Ingreso

![Pantalla de ingreso](docs/img/01-login.webp)

Se elige cómo se va a trabajar (Caja o Administrador) y se entra con Google o con usuario y contraseña. Las cuentas de los trabajadores las crea un administrador.

### Caja

![Caja abierta con su historial](docs/img/02-caja.webp)

Antes de vender hay que abrir la caja con un monto inicial. La pantalla muestra el efectivo esperado y el historial de sesiones de caja.

![Cierre de caja con el efectivo contado](docs/img/20-cierre-caja.webp)

Al cerrar se cuenta el efectivo y se compara con el esperado.

![Arqueo del último cierre](docs/img/21-arqueo.webp)

El arqueo muestra el efectivo esperado y el contado, la diferencia, y lo cobrado con tarjeta y con Yape.

### Venta

![Venta con dos productos y pago en efectivo](docs/img/03-venta.webp)

El catálogo se filtra por categoría o con el buscador (nombre, marca, SKU o código de barras) y muestra cuántas unidades quedan. El carrito pide el DNI del cliente y el servidor calcula el total con los descuentos que apliquen. Se puede pagar en efectivo, con tarjeta, con Yape o en forma mixta, y para el efectivo se calcula el vuelto.

![Pago mixto: efectivo, tarjeta y Yape en una misma venta](docs/img/17-pago-mixto.webp)

En el pago mixto se reparte el total entre efectivo, tarjeta y Yape, y la app avisa cuánto falta por asignar hasta que los pagos cubran el total.

### Comprobante

![Comprobante de la venta](docs/img/04-comprobante.webp)

Cobrar registra las líneas, los pagos, el movimiento de stock, la caja y la auditoría en una sola transacción. El comprobante es interno e incluye base imponible e IGV; no tiene validez tributaria. Si no hay un proveedor de RENIEC configurado, el nombre del cliente queda pendiente.

### Historial

![Historial de ventas](docs/img/05-historial.webp)

Lista las ventas con su número, fecha, vendedor, total y estado, y permite abrir el detalle de cada una.

![Detalle de una venta](docs/img/18-detalle-venta.webp)

Una venta se puede anular desde su detalle. El motivo es obligatorio, se devuelve el stock y, si hubo efectivo, sale de la caja. La anulación no se puede deshacer.

![Formulario de anulación con el motivo](docs/img/19-anular-venta.webp)

![Historial con una venta anulada](docs/img/19b-historial-anulada.webp)

### Panel

![Panel del modo admin](docs/img/06-panel.webp)

Resume el día: vendido, número de ventas, ticket promedio, anulaciones y variantes con stock bajo, además de las ventas de los últimos siete días.

### Catálogo

![Catálogo de productos](docs/img/07-catalogo.webp)

El catálogo organiza categorías, productos y variantes con su foto, y se puede ver como lista o en tarjetas.

![Catálogo en vista de tarjetas](docs/img/22-catalogo-tarjetas.webp)

### Stock

![Stock por variante](docs/img/08-stock.webp)

El stock muestra lo disponible, el mínimo y el estado de cada variante, y marca las que están por debajo del mínimo. Los cambios de stock quedan como movimientos.

![Ingreso o ajuste de stock con su motivo y el historial de movimientos](docs/img/24-stock-gestionar.webp)

Cada ingreso o ajuste pide la cantidad y un motivo, y deja registrado quién lo hizo.

### Clientes

![Compras de un cliente por DNI](docs/img/09-clientes.webp)

La búsqueda por DNI muestra las compras de ese cliente. Solo está disponible para administradores.

### Reportes

![Reporte resumen del día](docs/img/11-reportes.webp)

El resumen del día separa el total por método de pago y se puede exportar a CSV.

### Descuentos

![Formulario para crear una regla de descuento](docs/img/25-descuento-nuevo.webp)

Las reglas de descuento se aplican al total de la venta o a un producto, para todos los clientes o para una audiencia. Pueden ser un porcentaje, tienen una vigencia con fecha y hora de Lima y se pueden activar o desactivar. No son acumulables.

### Usuarios y auditoría

![Gestión de usuarios](docs/img/12-usuarios.webp)

![Formulario para crear una cuenta](docs/img/26-usuario-nuevo.webp)

![Registro de auditoría](docs/img/13-auditoria.webp)

Los administradores crean y desactivan cuentas. La auditoría guarda cada acción importante (ingresos, aperturas y cierres de caja, ventas) como un evento de solo inserción: no se puede editar ni borrar, y se puede filtrar por usuario, acción, entidad y fechas.

### Modo oscuro y celular

![Panel en modo oscuro](docs/img/14-modo-oscuro.webp)

![Venta y panel en pantalla de celular](docs/img/15-movil.webp)

![Caja, historial, stock y auditoría en pantalla de celular](docs/img/27-movil-galeria.webp)

La interfaz tiene modo oscuro y se adapta a pantallas pequeñas: el menú pasa al encabezado y las tablas se convierten en tarjetas.

## Cuentas de trabajadores

Un administrador crea cuentas en **Usuarios → Nueva cuenta** con usuario, nombre y rol. La app genera una contraseña temporal que se muestra una sola vez; la persona debe cambiarla al primer ingreso. Cinco intentos fallidos bloquean la cuenta 15 minutos. Las contraseñas se guardan con scrypt. El primer administrador entra con Google (`ADMIN_EMAIL`).

## Ejecutar con Google real

1. En la consola de Google Cloud, crea un cliente OAuth de tipo web con la URI de redirección `http://localhost:3000/auth/google/callback`.
2. Genera el archivo de entorno con `pnpm env:init` y completa en él `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `ADMIN_EMAIL` (el correo que entrará como primer administrador). `DATABASE_URL` y `SESSION_SECRET` ya quedan generadas.
3. Arranca:

```sh
pnpm db:up
pnpm db:migrate
pnpm build:web
pnpm start
```

4. Abre <http://localhost:3000>.

Variables opcionales: `PUBLIC_ORIGIN` (obligatoriamente HTTPS fuera de localhost), `HOST`, `PORT`, `SESSION_INACTIVITY_MINUTES`, y `RENIEC_API_URL` junto con `RENIEC_API_TOKEN`. Sin las dos últimas, los clientes quedan con el nombre pendiente.

## Despliegue en Render

Servicio web Node con PostgreSQL de Render.

- Build: `pnpm install --frozen-lockfile --prod=false && pnpm build:web`
- Start: `node scripts/migrar.ts up && node src/index.ts`
- Variables: `NODE_VERSION=24`, `HOST=0.0.0.0`, `DATABASE_URL` (URL interna de la base), `PUBLIC_ORIGIN` (la URL https del servicio), `SESSION_SECRET` (32 caracteres o más), y opcionalmente `ADMIN_EMAIL`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

## Pruebas y controles

```sh
pnpm check
```

Ejecuta tipos, lint, pruebas y búsqueda de secretos. Las pruebas necesitan la base levantada (`pnpm db:up`) y usan `pos_test`; `TEST_DB_NAME=pos_test_otra pnpm check` usa una base aparte. También están `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm secrets` y `pnpm audit`.

Controles del repositorio:

- Los hooks impiden trabajar directo sobre `main`, revisan secretos, lint y tipos en cada commit, y ejecutan `pnpm check` y `pnpm audit` antes de publicar.
- Los mensajes siguen Conventional Commits.
- El linter prohíbe comentarios, `any`, `console` y `eval`.
- Toda entrada externa se valida y el SQL va parametrizado.

## Límites conocidos

- Sin facturación electrónica: el comprobante es interno y sin validez tributaria.
- Una sola sucursal, sin modo sin conexión, sin lector de código de barras, sin devoluciones parciales y solo clientes con DNI.
- La integración con el proveedor de RENIEC no se ha probado contra el servicio real, y el ingreso con Google real no forma parte de las pruebas automáticas.
- No hay pantalla de Configuración porque el backend no tiene ajustes que cambiar.
- El carrito se conserva por pestaña (no entre pestañas ni equipos).
- El buscador del historial filtra solo la página visible y la búsqueda por DNI está en Clientes (solo administradores).
- Las fotos se guardan en la base de datos (máximo 512 KB cada una) y no se eliminan al reemplazarlas.
- El límite de consultas a RENIEC vive en memoria, así que sirve para una sola instancia.
- La interfaz no tiene pruebas automáticas de navegador; los formatos sí están probados.
