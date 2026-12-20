import { runner } from "node-pg-migrate";

export async function migrar(cadenaConexion: string, direccion: "up" | "down" = "up"): Promise<void> {
  await runner({
    databaseUrl: cadenaConexion,
    dir: "migrations",
    direction: direccion,
    migrationsTable: "pgmigrations",
    migrationLoaderStrategies: [{ extensions: [".sql"], loader: "sql" }],
    log: () => undefined,
  });
}
