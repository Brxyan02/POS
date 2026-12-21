import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { Autenticar } from "../../identidad/index.ts";
import { exigirAdmin } from "../../identidad/index.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import { parametrosId } from "./esquemas.ts";

const MAXIMO = 524_288;
const tipos = z.enum(["image/jpeg", "image/png", "image/webp"]);

function firmaValida(tipo: z.infer<typeof tipos>, datos: Buffer): boolean {
  if (tipo === "image/jpeg") return datos.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (tipo === "image/png") return datos.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return datos.subarray(0, 4).toString("latin1") === "RIFF" && datos.subarray(8, 12).toString("latin1") === "WEBP";
}

export function registrarRutasImagenes(
  app: FastifyInstance,
  { pool, autenticar }: { pool: pg.Pool; autenticar: Autenticar },
): void {
  app.addContentTypeParser(tipos.options, { parseAs: "buffer", bodyLimit: MAXIMO }, (_peticion, cuerpo, hecho) => {
    hecho(null, cuerpo);
  });

  async function exigirAdminAntesDeLeer(peticion: FastifyRequest) {
    const { usuario } = await autenticar(peticion);
    exigirAdmin(usuario);
  }

  app.post("/api/imagenes", { onRequest: exigirAdminAntesDeLeer }, async (peticion, respuesta) => {
    const tipo = tipos.parse(peticion.headers["content-type"]);
    const datos = peticion.body;
    if (!Buffer.isBuffer(datos) || !firmaValida(tipo, datos)) throw new ErrorDominio("INVALIDO", "El archivo no es una imagen válida");
    const { rows } = await pool.query<{ id: string }>(
      "INSERT INTO imagenes (tipo, contenido) VALUES ($1, $2) RETURNING id", [tipo, datos],
    );
    const ruta = `/imagenes/${rows[0]?.id ?? ""}`;
    return respuesta.status(201).header("location", ruta).send({ ruta });
  });

  app.get("/imagenes/:id", async (peticion, respuesta) => {
    await autenticar(peticion);
    const { id } = parametrosId.parse(peticion.params);
    const { rows } = await pool.query<{ tipo: string; contenido: Buffer }>(
      "SELECT tipo, contenido FROM imagenes WHERE id = $1", [id],
    );
    const imagen = rows[0];
    if (imagen === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Imagen no encontrada");
    return respuesta.type(imagen.tipo)
      .header("cache-control", "private, max-age=31536000, immutable")
      .header("x-content-type-options", "nosniff")
      .header("content-security-policy", "default-src 'none'; sandbox")
      .send(imagen.contenido);
  });
}
