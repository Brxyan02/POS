import { cargarArchivoEnv, cargarConfiguracion } from "../src/shared/configuracion.ts";
import { migrar } from "../src/shared/base-datos/migrar.ts";

cargarArchivoEnv();
const direccion = process.argv[2] === "down" ? "down" : "up";
await migrar(cargarConfiguracion().DATABASE_URL, direccion);
process.stdout.write(`migrations ${direccion}: done\n`);
