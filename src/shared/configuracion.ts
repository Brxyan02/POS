import { existsSync } from "node:fs";
import { z } from "zod";

const esquema = z.object({
  DATABASE_URL: z.url(),
  TEST_DATABASE_URL: z.url().optional(),
});

export type Configuracion = z.infer<typeof esquema>;

export function cargarArchivoEnv(): void {
  if (existsSync(".env")) process.loadEnvFile(".env");
}

export function cargarConfiguracion(entorno: NodeJS.ProcessEnv = process.env): Configuracion {
  return esquema.parse(entorno);
}
