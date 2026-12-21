import pg from "pg";

export function crearPool(cadenaConexion: string): pg.Pool {
  return new pg.Pool({ connectionString: cadenaConexion, max: 10 });
}
