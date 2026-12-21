import type { Consultable } from "../../shared/base-datos/consultable.ts";

export interface EventoAuditoria {
  usuarioId: string;
  accion: string;
  entidad: string;
  entidadId: string;
  anterior?: Record<string, unknown>;
  nuevo?: Record<string, unknown>;
}

export async function registrarEvento(db: Consultable, evento: EventoAuditoria): Promise<void> {
  await db.query(
    `INSERT INTO eventos_auditoria (usuario_id, accion, entidad, entidad_id, anterior, nuevo)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [evento.usuarioId, evento.accion, evento.entidad, evento.entidadId, evento.anterior ?? null, evento.nuevo ?? null],
  );
}
