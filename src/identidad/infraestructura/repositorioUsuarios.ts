import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import type { Rol, Usuario } from "../dominio/usuario.ts";

const COLUMNAS = "id, correo, nombre, rol, activo";

export async function buscarPorCorreo(db: Consultable, correo: string): Promise<Usuario | undefined> {
  const resultado = await db.query<Usuario>(`SELECT ${COLUMNAS} FROM usuarios WHERE correo = $1`, [correo]);
  return resultado.rows[0];
}

export async function buscarPorCorreoParaIngreso(db: Consultable, correo: string): Promise<Usuario | undefined> {
  const resultado = await db.query<Usuario>(`SELECT ${COLUMNAS} FROM usuarios WHERE correo = $1 FOR SHARE`, [correo]);
  return resultado.rows[0];
}

export async function esAdminActivoBloqueando(db: Consultable, id: string): Promise<boolean> {
  const resultado = await db.query("SELECT 1 FROM usuarios WHERE id = $1 AND rol = 'ADMIN' AND activo FOR SHARE", [id]);
  return resultado.rows.length === 1;
}

export async function esUsuarioActivoBloqueando(db: Consultable, id: string): Promise<boolean> {
  const resultado = await db.query("SELECT 1 FROM usuarios WHERE id = $1 AND activo FOR SHARE", [id]);
  return resultado.rows.length === 1;
}

export async function nombresDeUsuarios(db: Consultable, ids: readonly string[]): Promise<Map<string, string>> {
  const resultado = await db.query<Pick<Usuario, "id" | "nombre">>(
    "SELECT id, nombre FROM usuarios WHERE id = ANY($1::uuid[])", [ids],
  );
  return new Map(resultado.rows.map(({ id, nombre }) => [id, nombre]));
}

export async function buscarPorIdParaActualizar(db: Consultable, id: string): Promise<Usuario | undefined> {
  const resultado = await db.query<Usuario>(`SELECT ${COLUMNAS} FROM usuarios WHERE id = $1 FOR UPDATE`, [id]);
  return resultado.rows[0];
}

export async function listar(db: Consultable): Promise<Usuario[]> {
  const resultado = await db.query<Usuario>(`SELECT ${COLUMNAS} FROM usuarios ORDER BY correo`);
  return resultado.rows;
}

export async function contar(db: Consultable): Promise<number> {
  const resultado = await db.query<{ total: number }>("SELECT count(*)::int AS total FROM usuarios");
  return resultado.rows[0]?.total ?? 0;
}

export async function bloquearAdminsActivos(db: Consultable): Promise<string[]> {
  const resultado = await db.query<{ id: string }>("SELECT id FROM usuarios WHERE rol = 'ADMIN' AND activo ORDER BY id FOR UPDATE");
  return resultado.rows.map((fila) => fila.id);
}

export async function insertar(db: Consultable, datos: { correo: string; nombre: string; rol: Rol }): Promise<Usuario> {
  const resultado = await db.query<Usuario>(
    `INSERT INTO usuarios (correo, nombre, rol) VALUES ($1, $2, $3)
     ON CONFLICT (correo) DO NOTHING RETURNING ${COLUMNAS}`,
    [datos.correo, datos.nombre, datos.rol],
  );
  const usuario = resultado.rows[0];
  if (usuario === undefined) throw new ErrorDominio("CONFLICTO", "Ese correo ya está autorizado");
  return usuario;
}

export async function actualizar(db: Consultable, usuario: Usuario): Promise<void> {
  await db.query("UPDATE usuarios SET nombre = $2, rol = $3, activo = $4 WHERE id = $1", [
    usuario.id,
    usuario.nombre,
    usuario.rol,
    usuario.activo,
  ]);
}
