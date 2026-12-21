import type { FastifyInstance } from "fastify";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { ADMIN, como, crearAppDePrueba, ingresar, ingresarCajero, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("datos")]);
let app: FastifyInstance;
let admin: string;

beforeEach(async () => {
  await limpiarBase(pool);
  app = await crearAppDePrueba(pool);
  admin = (await ingresar(app, ADMIN)).sesion;
});
afterAll(async () => { await pool.end(); });

const subir = (sesion: string, payload: Buffer, tipo = "image/png") =>
  como(app, sesion, { method: "POST", url: "/api/imagenes", payload, headers: { "content-type": tipo } });

async function crearProducto() {
  const categoria = await como(app, admin, { method: "POST", url: "/api/categorias", payload: { nombre: "Audio" } });
  const respuesta = await como(app, admin, {
    method: "POST", url: "/api/productos",
    payload: { categoriaId: categoria.json<{ id: string }>().id, nombre: "Audífono", marca: "Marca", descripcion: "",
      variantes: [{ atributos: { Color: "Negro" }, precioCentimos: 1000 }] },
  });
  return respuesta.json<{ variantes: { id: string; imagen: string | null }[] }>().variantes[0];
}

describe("imágenes", () => {
  it("CAT-10 un ADMIN sube una imagen y la sesión la puede leer", async () => {
    const subida = await subir(admin, PNG);
    expect(subida.statusCode).toBe(201);
    const { ruta } = subida.json<{ ruta: string }>();
    const leida = await como(app, admin, { method: "GET", url: ruta });
    expect(leida.headers["content-type"]).toBe("image/png");
    expect(leida.headers["x-content-type-options"]).toBe("nosniff");
    expect(leida.rawPayload.equals(PNG)).toBe(true);
    expect(leida.headers["cache-control"]).toContain("private");
    const anonima = await app.inject({ method: "GET", url: ruta });
    expect(anonima.statusCode).toBe(401);
    expect(anonima.headers["cache-control"]).toBe("no-store");
  });

  it("CAT-11 rechaza lo que no es imagen, lo demasiado grande y a un CAJERO", async () => {
    expect((await subir(admin, Buffer.from("<svg onload=x>"))).statusCode).toBe(400);
    expect((await subir(admin, PNG, "image/jpeg")).statusCode).toBe(400);
    expect((await subir(admin, Buffer.concat([PNG, Buffer.alloc(600_000)]))).statusCode).toBe(413);
    const cajero = await ingresarCajero(app, admin);
    expect((await subir(cajero, PNG)).statusCode).toBe(403);
  });

  it("CAT-12 una variante puede tener su propia imagen y el cambio se audita", async () => {
    const variante = await crearProducto();
    expect(variante?.imagen).toBeNull();
    const { ruta } = (await subir(admin, PNG)).json<{ ruta: string }>();
    const cambio = await como(app, admin, { method: "PATCH", url: `/api/variantes/${variante?.id ?? ""}`, payload: { imagen: ruta } });
    expect(cambio.json<{ imagen: string }>().imagen).toBe(ruta);
    const lista = await como(app, admin, { method: "GET", url: "/api/variantes" });
    expect(lista.json<{ datos: { imagen: string }[] }>().datos[0]?.imagen).toBe(ruta);
    const { rows } = await pool.query("SELECT 1 FROM eventos_auditoria WHERE accion = 'VARIANTE_MODIFICADA'");
    expect(rows).toHaveLength(1);
  });
});
