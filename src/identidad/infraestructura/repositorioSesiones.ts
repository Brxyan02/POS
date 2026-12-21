import { createHash } from "node:crypto";
import type { Consultable } from "../../shared/base-datos/consultable.ts";
import type { Modo, Usuario } from "../dominio/usuario.ts";

export interface SesionActiva {
  usuario: Usuario;
  modo: Modo;
}

export interface LimitesSesion {
  actividadDesde: Date;
  creadaDesde: Date;
}

const hash = (token: string): string => createHash("sha256").update(token).digest("hex");

export async function crear(
  db: Consultable,
  datos: { token: string; usuarioId: string; modo: Modo; ahora: Date },
): Promise<void> {
  await db.query(
    `INSERT INTO sesiones (token_hash, usuario_id, modo, creada_en, ultima_actividad_en)
     VALUES ($1, $2, $3, $4, $4)`,
    [hash(datos.token), datos.usuarioId, datos.modo, datos.ahora],
  );
}

export async function tocarYObtener(
  db: Consultable,
  token: string,
  ahora: Date,
  limites: LimitesSesion,
): Promise<SesionActiva | undefined> {
  const resultado = await db.query<Usuario & { modo: Modo }>(
    `UPDATE sesiones s SET ultima_actividad_en = $2
       FROM usuarios u
      WHERE s.token_hash = $1 AND u.id = s.usuario_id AND u.activo AND s.ultima_actividad_en > $3 AND s.creada_en > $4
  RETURNING u.id, u.correo, u.usuario, u.nombre, u.rol, u.activo, u.debe_cambiar_clave AS "debeCambiarClave", s.modo`,
    [hash(token), ahora, limites.actividadDesde, limites.creadaDesde],
  );
  const fila = resultado.rows[0];
  if (fila === undefined) return undefined;
  const { modo, ...usuario } = fila;
  return { usuario, modo };
}

export async function cambiarModo(db: Consultable, token: string, modo: Modo): Promise<void> {
  await db.query("UPDATE sesiones SET modo = $2 WHERE token_hash = $1", [hash(token), modo]);
}

export async function eliminar(db: Consultable, token: string): Promise<boolean> {
  return (await db.query("DELETE FROM sesiones WHERE token_hash = $1", [hash(token)])).rowCount === 1;
}

export async function eliminarDeUsuario(db: Consultable, usuarioId: string): Promise<void> {
  await db.query("DELETE FROM sesiones WHERE usuario_id = $1", [usuarioId]);
}

export async function eliminarExpiradas(db: Consultable, limites: LimitesSesion): Promise<void> {
  await db.query("DELETE FROM sesiones WHERE ultima_actividad_en <= $1 OR creada_en <= $2", [
    limites.actividadDesde,
    limites.creadaDesde,
  ]);
}

export async function eliminarOtras(db: Consultable, usuarioId: string, token: string): Promise<void> {
  await db.query("DELETE FROM sesiones WHERE usuario_id = $1 AND token_hash <> $2", [usuarioId, hash(token)]);
}
