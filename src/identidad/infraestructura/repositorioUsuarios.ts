import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import type { Rol, Usuario } from "../dominio/usuario.ts";

const COLUMNAS = `id, correo, usuario, nombre, rol, activo, debe_cambiar_clave AS "debeCambiarClave"`;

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
  const resultado = await db.query<Usuario>(`SELECT ${COLUMNAS} FROM usuarios ORDER BY nombre, id`);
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

export async function insertarLocal(
  db: Consultable,
  datos: { usuario: string; nombre: string; rol: Rol; claveHash: string },
): Promise<Usuario> {
  const resultado = await db.query<Usuario>(
    `INSERT INTO usuarios (usuario, nombre, rol, clave_hash, debe_cambiar_clave) VALUES ($1, $2, $3, $4, true)
     ON CONFLICT (usuario) DO NOTHING RETURNING ${COLUMNAS}`,
    [datos.usuario, datos.nombre, datos.rol, datos.claveHash],
  );
  const usuario = resultado.rows[0];
  if (usuario === undefined) throw new ErrorDominio("CONFLICTO", "Ese usuario ya existe");
  return usuario;
}

export async function registrarIntento(
  db: Consultable,
  usuario: string,
  ahora: Date,
  maximo: number,
  bloqueoHasta: Date,
): Promise<{ id: string; claveHash: string; intentos: number } | undefined> {
  const resultado = await db.query<{ id: string; claveHash: string; intentos: number }>(
    `UPDATE usuarios SET
        intentos_fallidos = CASE WHEN bloqueado_hasta IS NULL THEN intentos_fallidos + 1 ELSE 1 END,
        bloqueado_hasta = CASE WHEN bloqueado_hasta IS NULL AND intentos_fallidos + 1 >= $3 THEN $4::timestamptz END
      WHERE usuario = $1 AND activo AND clave_hash IS NOT NULL AND (bloqueado_hasta IS NULL OR bloqueado_hasta <= $2)
  RETURNING id, clave_hash AS "claveHash", intentos_fallidos AS intentos`,
    [usuario, ahora, maximo, bloqueoHasta],
  );
  return resultado.rows[0];
}

export async function confirmarIngreso(db: Consultable, id: string, claveHash: string): Promise<Usuario | undefined> {
  const resultado = await db.query<Usuario>(
    `UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL
      WHERE id = $1 AND activo AND clave_hash = $2 RETURNING ${COLUMNAS}`,
    [id, claveHash],
  );
  return resultado.rows[0];
}

export async function cambiarClave(
  db: Consultable,
  datos: { id: string; anterior: string; claveHash: string },
): Promise<boolean> {
  const resultado = await db.query(
    `UPDATE usuarios SET clave_hash = $3, debe_cambiar_clave = false, intentos_fallidos = 0, bloqueado_hasta = NULL
      WHERE id = $1 AND clave_hash = $2`,
    [datos.id, datos.anterior, datos.claveHash],
  );
  return resultado.rowCount === 1;
}

export async function restablecerClave(db: Consultable, id: string, claveHash: string): Promise<void> {
  await db.query(
    `UPDATE usuarios SET clave_hash = $2, debe_cambiar_clave = true, intentos_fallidos = 0, bloqueado_hasta = NULL
      WHERE id = $1`,
    [id, claveHash],
  );
}
