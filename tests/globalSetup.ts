import { cargarArchivoEnv } from "../src/shared/configuracion.ts";
import { migrar } from "../src/shared/base-datos/migrar.ts";

export async function setup(): Promise<void> {
  cargarArchivoEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (url === undefined) throw new Error("TEST_DATABASE_URL is required to run the tests");
  await migrar(url, "up");
}
