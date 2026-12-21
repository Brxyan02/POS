import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import { exigirAdmin, type Autenticar } from "../../identidad/index.ts";
import { camposRango, ordenado } from "../../shared/fechasLima.ts";

const entero = (maximo: number) => z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(1).max(maximo));
const consulta = z.strictObject({
  usuarioId: z.uuid().optional(),
  accion: z.string().regex(/^[A-Z_0-9]{1,80}$/u).optional(),
  entidad: z.string().regex(/^[a-z_0-9]{1,80}$/u).optional(),
  ...camposRango,
  pagina: entero(100_000).default(1),
  limite: entero(100).default(20),
}).refine(ordenado);

export function registrarRutasAuditoria(
  app: FastifyInstance, { pool, autenticar }: { pool: pg.Pool; autenticar: Autenticar },
): void {
  app.get("/api/auditoria", async (peticion) => {
    exigirAdmin((await autenticar(peticion)).usuario);
    const { usuarioId, accion, entidad, desde, hasta, pagina, limite } = consulta.parse(peticion.query);
    const { rows } = await pool.query(
      `SELECT e.id::text, e.usuario_id AS "usuarioId", u.nombre AS "usuarioNombre", e.accion, e.entidad,
              e.entidad_id AS "entidadId", e.ocurrido_en AS "ocurridoEn",
              e.anterior - ARRAY['motivo', 'imagen', 'descripcion'] AS anterior,
              e.nuevo - ARRAY['motivo', 'imagen', 'descripcion'] AS nuevo
         FROM eventos_auditoria e JOIN usuarios u ON u.id = e.usuario_id
        WHERE ($1::uuid IS NULL OR e.usuario_id = $1)
          AND ($2::text IS NULL OR e.accion = $2)
          AND ($3::text IS NULL OR e.entidad = $3)
          AND ($4::date IS NULL OR e.ocurrido_en >= ($4::date::timestamp AT TIME ZONE 'America/Lima'))
          AND ($5::date IS NULL OR e.ocurrido_en < (($5::date + 1)::timestamp AT TIME ZONE 'America/Lima'))
        ORDER BY e.ocurrido_en DESC, e.id DESC
        LIMIT $6 OFFSET $7`,
      [usuarioId, accion, entidad, desde, hasta, limite + 1, (pagina - 1) * limite],
    );
    return { datos: rows.slice(0, limite), pagina, limite, hayMas: rows.length > limite };
  });
}
