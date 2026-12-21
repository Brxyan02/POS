# Baratazo

Punto de venta para una tienda de electrónica de una sola sucursal. Es un proyecto de portafolio, construido primero desde la especificación (`docs/spec/`) y con diseño guiado por el dominio.

Permite abrir caja, vender con pago mixto (efectivo, tarjeta y Yape), identificar al cliente por DNI, aplicar descuentos, anular con motivo, cuadrar la caja, administrar catálogo, stock, descuentos y usuarios, y revisar reportes y auditoría. El dinero se guarda en céntimos enteros y las fechas se interpretan en America/Lima.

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

## Capturas

![Venta](docs/img/venta.png)
![Panel en modo oscuro](docs/img/panel-oscuro.png)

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
