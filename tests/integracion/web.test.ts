import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { crearApp } from "../../src/app.ts";
import { crearPool } from "../../src/shared/base-datos/pool.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
let app: FastifyInstance;

beforeAll(async () => {
  app = await crearApp({
    pool,
    proveedor: undefined,
    secretoCookie: "x".repeat(32),
    origenPublico: "http://127.0.0.1",
    correoAdminInicial: undefined,
    minutosInactividad: 30,
    directorioWeb: fileURLToPath(new URL("../../web", import.meta.url)),
  });
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("interfaz servida por Fastify", () => {
  it("sirve la portada y sus recursos sin reemplazar las respuestas de la API", async () => {
    const portada = await app.inject({ url: "/" });
    expect(portada.statusCode).toBe(200);
    expect(portada.headers["content-type"]).toContain("text/html");
    expect(portada.body).toContain("<title>Baratazo");
    expect((await app.inject({ url: "/web/src/estilos.css" })).headers["content-type"]).toContain("text/css");
    expect((await app.inject({ url: "/api/sesion" })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/no-existe" })).statusCode).toBe(404);
    expect((await app.inject({ url: "/auth/demo" })).statusCode).toBe(404);
  });

  it("devuelve al inicio al navegador cuando el ingreso no está disponible", async () => {
    const navegador = await app.inject({ url: "/auth/google", headers: { accept: "text/html" } });
    expect(navegador.statusCode).toBe(302);
    expect(navegador.headers.location).toBe("/?ingreso=no-disponible");
    expect((await app.inject({ url: "/auth/google" })).statusCode).toBe(404);
  });
});
