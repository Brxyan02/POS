import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

if (existsSync(".env")) {
  process.stdout.write(".env already exists, nothing changed\n");
  process.exit(0);
}

const usuario = "pos";
const clave = randomBytes(24).toString("hex");
const base = (nombre) => `postgres://${usuario}:${clave}@127.0.0.1:5440/${nombre}`;

writeFileSync(
  ".env",
  [
    `POSTGRES_USER=${usuario}`,
    `POSTGRES_PASSWORD=${clave}`,
    "POSTGRES_DB=pos",
    `DATABASE_URL=${base("pos")}`,
    `TEST_DATABASE_URL=${base("pos_test")}`,
    "",
  ].join("\n"),
  { mode: 0o600 },
);
process.stdout.write(".env created with a random local password\n");
