import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { conTransaccion } from "../../src/shared/base-datos/transaccion.ts";

const url = process.env.TEST_DATABASE_URL ?? "";
const pool = crearPool(url);

beforeAll(async () => {
  await pool.query("CREATE TABLE IF NOT EXISTS prueba_transaccion (id integer)");
  await pool.query("TRUNCATE prueba_transaccion");
});

afterAll(async () => {
  await pool.query("DROP TABLE IF EXISTS prueba_transaccion");
  await pool.end();
});

describe("base de datos", () => {
  it("responde a una consulta simple", async () => {
    const resultado = await pool.query<{ ok: number }>("SELECT 1 AS ok");
    expect(resultado.rows[0]?.ok).toBe(1);
  });

  it("tiene la extension citext tras migrar", async () => {
    const resultado = await pool.query<{ extname: string }>(
      "SELECT extname FROM pg_extension WHERE extname = 'citext'",
    );
    expect(resultado.rowCount).toBe(1);
  });

  it("confirma los cambios de una transaccion exitosa", async () => {
    await conTransaccion(pool, async (cliente) => {
      await cliente.query("INSERT INTO prueba_transaccion (id) VALUES (1)");
    });
    const resultado = await pool.query<{ total: string }>("SELECT count(*) AS total FROM prueba_transaccion");
    expect(resultado.rows[0]?.total).toBe("1");
  });

  it("revierte todo si la transaccion falla", async () => {
    await expect(
      conTransaccion(pool, async (cliente) => {
        await cliente.query("INSERT INTO prueba_transaccion (id) VALUES (2)");
        throw new Error("fallo provocado");
      }),
    ).rejects.toThrow("fallo provocado");
    const resultado = await pool.query<{ total: string }>("SELECT count(*) AS total FROM prueba_transaccion WHERE id = 2");
    expect(resultado.rows[0]?.total).toBe("0");
  });
});
