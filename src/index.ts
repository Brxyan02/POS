import { crearApp } from "./app.ts";
import { crearProveedorGoogle } from "./identidad/index.ts";
import { crearPool } from "./shared/base-datos/pool.ts";
import { cargarArchivoEnv, cargarConfiguracion } from "./shared/configuracion.ts";

cargarArchivoEnv();
const config = cargarConfiguracion();
const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, SESSION_SECRET: secretoCookie } = config;
if (secretoCookie === undefined) throw new Error("SESSION_SECRET is required to start the server");

const proveedor =
  clientId !== undefined && clientSecret !== undefined
    ? crearProveedorGoogle({ clientId, clientSecret, redirectUri: `${config.PUBLIC_ORIGIN}/auth/google/callback` })
    : undefined;

const app = await crearApp({
  pool: crearPool(config.DATABASE_URL),
  proveedor,
  secretoCookie,
  origenPublico: config.PUBLIC_ORIGIN,
  correoAdminInicial: config.ADMIN_EMAIL,
  minutosInactividad: config.SESSION_INACTIVITY_MINUTES,
  registrar: true,
});

await app.listen({ port: config.PORT, host: config.HOST });
