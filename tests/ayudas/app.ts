import type { FastifyInstance, InjectOptions } from "fastify";
import type pg from "pg";
import { crearApp } from "../../src/app.ts";
import { consultarDniFalso, type ConsultarDni } from "../../src/clientes/index.ts";
import type { PerfilGoogle, ProveedorIdentidad } from "../../src/identidad/index.ts";
import { conTransaccion } from "../../src/shared/base-datos/transaccion.ts";

export const ADMIN = "admin@baratazo.test";
export const CAJERO = "cajero@baratazo.test";

const proveedor: ProveedorIdentidad = {
  solicitar: (estado) => Promise.resolve({ url: `https://proveedor.test/?state=${estado}`, verificador: "v" }),
  canjear: (codigo) => Promise.resolve<PerfilGoogle>({ correo: codigo, nombre: "Persona de prueba" }),
};

export function crearAppDePrueba(
  pool: pg.Pool, ahora: () => Date = () => new Date(), consultarDni: ConsultarDni = consultarDniFalso,
): ReturnType<typeof crearApp> {
  return crearApp({
    pool,
    proveedor,
    secretoCookie: "x".repeat(32),
    origenPublico: "http://localhost:3000",
    correoAdminInicial: ADMIN,
    minutosInactividad: 30,
    ahora,
    consultarDni,
  });
}

export async function limpiarBase(pool: pg.Pool): Promise<void> {
  await conTransaccion(pool, async (db) => {
    const tablas = await db.query<{ tabla: string }>(
      "SELECT quote_ident(tablename) AS tabla FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'pgmigrations'",
    );
    for (const { tabla } of tablas.rows) await db.query(`ALTER TABLE ${tabla} DISABLE TRIGGER USER`);
    await db.query(`TRUNCATE ${tablas.rows.map((fila) => fila.tabla).join(", ")} RESTART IDENTITY CASCADE`);
    for (const { tabla } of tablas.rows) await db.query(`ALTER TABLE ${tabla} ENABLE TRIGGER USER`);
  });
}

export async function ingresar(app: FastifyInstance, correo: string): Promise<{ estado: number; sesion: string }> {
  const inicio = await app.inject({ method: "GET", url: "/auth/google" });
  const oauth = inicio.cookies.find((c) => c.name === "oauth")?.value ?? "";
  const estado = new URL(String(inicio.headers.location)).searchParams.get("state") ?? "";
  const retorno = await app.inject({
    method: "GET",
    url: `/auth/google/callback?code=${encodeURIComponent(correo)}&state=${estado}`,
    cookies: { oauth },
  });
  return { estado: retorno.statusCode, sesion: retorno.cookies.find((c) => c.name === "sesion")?.value ?? "" };
}

export const como = (app: FastifyInstance, sesion: string, opciones: InjectOptions) =>
  app.inject({ ...opciones, cookies: { sesion } });

export async function ingresarCajero(app: FastifyInstance, admin: string, correo = CAJERO): Promise<string> {
  await como(app, admin, { method: "POST", url: "/api/usuarios", payload: { correo, nombre: "Caja", rol: "CAJERO" } });
  return (await ingresar(app, correo)).sesion;
}
