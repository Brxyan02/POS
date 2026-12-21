import { existsSync } from "node:fs";
import { z } from "zod";

const opcional = <T extends z.ZodType>(tipo: T) =>
  z.preprocess((valor) => (valor === "" ? undefined : valor), tipo.optional());

const esquema = z.object({
  DATABASE_URL: z.url(),
  TEST_DATABASE_URL: z.url().optional(),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default("127.0.0.1"),
  PUBLIC_ORIGIN: z
    .url()
    .default("http://localhost:3000")
    .transform((valor) => new URL(valor))
    .refine((url) => url.protocol === "https:" || ["localhost", "127.0.0.1"].includes(url.hostname), {
      error: "PUBLIC_ORIGIN must use https outside localhost",
    })
    .transform((url) => url.origin),
  SESSION_SECRET: opcional(z.string().min(32)),
  SESSION_INACTIVITY_MINUTES: z.coerce.number().int().positive().default(60),
  ADMIN_EMAIL: opcional(z.email()),
  GOOGLE_CLIENT_ID: opcional(z.string()),
  GOOGLE_CLIENT_SECRET: opcional(z.string()),
  RENIEC_API_URL: opcional(z.url()
    .transform((valor) => new URL(valor))
    .refine((url) => url.protocol === "https:" && url.username === "" && url.password === ""
      && url.search === "" && url.hash === "", { error: "RENIEC_API_URL must be an HTTPS endpoint" })),
  RENIEC_API_TOKEN: opcional(z.string().trim().min(1)),
}).refine((config) => (config.RENIEC_API_URL === undefined) === (config.RENIEC_API_TOKEN === undefined), {
  error: "Set both RENIEC_API_URL and RENIEC_API_TOKEN, or neither",
});

export type Configuracion = z.infer<typeof esquema>;

export function cargarArchivoEnv(): void {
  if (existsSync(".env")) process.loadEnvFile(".env");
}

export function cargarConfiguracion(entorno: NodeJS.ProcessEnv = process.env): Configuracion {
  return esquema.parse(entorno);
}
