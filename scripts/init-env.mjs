import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const secreto = (bytes) => randomBytes(bytes).toString("hex");

if (!existsSync(".env")) {
  const clave = secreto(24);
  const base = (nombre) => `postgres://pos:${clave}@127.0.0.1:5440/${nombre}`;
  writeFileSync(
    ".env",
    [
      "POSTGRES_USER=pos",
      `POSTGRES_PASSWORD=${clave}`,
      "POSTGRES_DB=pos",
      `DATABASE_URL=${base("pos")}`,
      `TEST_DATABASE_URL=${base("pos_test")}`,
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
}

const contenido = readFileSync(".env", "utf8");
if (contenido !== "" && !contenido.endsWith("\n")) appendFileSync(".env", "\n");

const actuales = new Set(
  contenido
    .split("\n")
    .map((linea) => linea.split("=")[0]),
);
const nuevas = Object.entries({
  SESSION_SECRET: secreto(32),
  ADMIN_EMAIL: "",
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
}).filter(([nombre]) => !actuales.has(nombre));

appendFileSync(".env", nuevas.map(([nombre, valor]) => `${nombre}=${valor}\n`).join(""));
process.stdout.write(`.env ready, added: ${nuevas.map(([nombre]) => nombre).join(", ") || "nothing"}\n`);
