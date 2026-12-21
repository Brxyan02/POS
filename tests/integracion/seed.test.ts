import { spawnSync } from "node:child_process";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { limpiarBase } from "../ayudas/app.ts";

const url = process.env.TEST_DATABASE_URL ?? "";
const pool = crearPool(url);

function seed(entorno: string) {
  const base = new URL(url);
  if (base.pathname !== "/pos_test" && !base.pathname.startsWith("/pos_test_")) throw new Error("Se necesita la base de pruebas");
  return spawnSync(process.execPath, ["scripts/seed.ts"], {
    env: { ...process.env, SEED_DATABASE_URL: base.href, NODE_ENV: entorno }, encoding: "utf8",
  });
}

beforeEach(async () => limpiarBase(pool));
afterAll(async () => pool.end());

describe("datos de demostración", () => {
  it("rechaza producción sin escribir", async () => {
    const resultado = seed("production");
    expect(resultado.status).toBe(1);
    expect(resultado.stderr).toContain("producción");
    expect(await pool.query("SELECT 1 FROM productos")).toMatchObject({ rowCount: 0 });
  });

  it("crea catálogo, inventario, clientes y ventas ficticias en una base vacía; rechaza repetir", async () => {
    const resultado = seed("test");
    expect(resultado.status, resultado.stderr).toBe(0);
    expect(await pool.query("SELECT 1 FROM productos")).toMatchObject({ rowCount: 40 });
    expect(await pool.query("SELECT 1 FROM variantes WHERE stock_actual > 0")).toMatchObject({ rowCount: 80 });
    expect(await pool.query("SELECT 1 FROM usuarios WHERE correo::text LIKE '%@baratazo.test'")).toMatchObject({ rowCount: 3 });
    expect(await pool.query("SELECT 1 FROM clientes WHERE dni LIKE '0000000%' AND estado = 'VERIFICADO'")).toMatchObject({ rowCount: 3 });
    expect(await pool.query(
      `SELECT 1 FROM ventas v JOIN sesiones_caja c ON c.id = v.sesion_caja_id
        WHERE v.ocurrida_en BETWEEN c.abierta_en AND c.cerrada_en AND v.ocurrida_en < now()`,
    )).toMatchObject({ rowCount: 12 });
    expect(await pool.query("SELECT 1 FROM anulaciones_venta")).toMatchObject({ rowCount: 1 });
    expect(await pool.query("SELECT 1 FROM eventos_auditoria WHERE accion = 'VENTA_COMPLETADA'")).toMatchObject({ rowCount: 12 });
    const repetido = seed("test");
    expect(repetido.status).toBe(1);
    expect(repetido.stderr).toContain("productos ni ventas");
    expect(await pool.query("SELECT 1 FROM ventas")).toMatchObject({ rowCount: 12 });
  });

  it("revierte toda la carga si falla una venta, y permite reintentar", async () => {
    await pool.query("ALTER TABLE ventas ADD CONSTRAINT prueba_seed_venta CHECK (total_centimos = 0)");
    try {
      expect(seed("test").status).toBe(1);
      for (const consulta of [
        "SELECT 1 FROM usuarios", "SELECT 1 FROM productos", "SELECT 1 FROM ventas", "SELECT 1 FROM sesiones_caja",
        "SELECT 1 FROM eventos_auditoria",
      ]) expect(await pool.query(consulta)).toMatchObject({ rowCount: 0 });
    } finally {
      await pool.query("ALTER TABLE ventas DROP CONSTRAINT prueba_seed_venta");
    }
    expect(seed("test").status).toBe(0);
  });
});
