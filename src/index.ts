import { fileURLToPath } from "node:url";
import { crearApp } from "./app.ts";
import { consultarDniFalso, consultarDniNoDisponible, crearConsultaReniecHttp } from "./clientes/index.ts";
import { crearProveedorGoogle } from "./identidad/index.ts";
import { crearPool } from "./shared/base-datos/pool.ts";
import { cargarArchivoEnv, cargarConfiguracion } from "./shared/configuracion.ts";

cargarArchivoEnv();
const config = cargarConfiguracion();
const directorioWeb = fileURLToPath(new URL("../web/dist/", import.meta.url));
const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, SESSION_SECRET: secretoCookie } = config;
if (secretoCookie === undefined) throw new Error("SESSION_SECRET is required to start the server");

const proveedor =
  clientId !== undefined && clientSecret !== undefined
    ? crearProveedorGoogle({ clientId, clientSecret, redirectUri: `${config.PUBLIC_ORIGIN}/auth/google/callback` })
    : undefined;

const { RENIEC_API_URL: reniecUrl, RENIEC_API_TOKEN: reniecToken } = config;
const usarReniecFalso =
  (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") &&
  !config.PUBLIC_ORIGIN.startsWith("https://");
const consultarDni = usarReniecFalso ? consultarDniFalso
  : reniecUrl !== undefined && reniecToken !== undefined
    ? crearConsultaReniecHttp({ url: reniecUrl, token: reniecToken })
    : consultarDniNoDisponible;

const app = await crearApp({
  pool: crearPool(config.DATABASE_URL),
  proveedor,
  consultarDni,
  secretoCookie,
  origenPublico: config.PUBLIC_ORIGIN,
  correoAdminInicial: config.ADMIN_EMAIL,
  minutosInactividad: config.SESSION_INACTIVITY_MINUTES,
  registrar: true,
  directorioWeb,
});

if (!usarReniecFalso && (reniecUrl === undefined || reniecToken === undefined)) {
  app.log.warn("RENIEC is not configured, client names will stay pending");
}

await app.listen({ port: config.PORT, host: config.HOST });
