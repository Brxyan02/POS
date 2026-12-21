import pg from "pg";
import { cargarArchivoEnv } from "../src/shared/configuracion.ts";
import { migrar } from "../src/shared/base-datos/migrar.ts";

async function crearSiFalta(url: URL, nombre: string): Promise<void> {
  if (!/^pos_test_[a-z_]+$/.test(nombre)) throw new Error("TEST_DB_NAME must look like pos_test_<name>");
  const cliente = new pg.Client({ connectionString: url.href });
  await cliente.connect();
  const existe = await cliente.query("SELECT 1 FROM pg_database WHERE datname = $1", [nombre]);
  if (existe.rowCount === 0) await cliente.query(`CREATE DATABASE ${nombre}`);
  await cliente.end();
}

export async function setup(): Promise<void> {
  cargarArchivoEnv();
  const base = process.env.TEST_DATABASE_URL;
  if (base === undefined) throw new Error("TEST_DATABASE_URL is required to run the tests");
  const url = new URL(base);
  const nombre = process.env.TEST_DB_NAME;
  if (nombre !== undefined) {
    await crearSiFalta(url, nombre);
    url.pathname = `/${nombre}`;
    process.env.TEST_DATABASE_URL = url.href;
  }
  await migrar(url.href, "up");
}
