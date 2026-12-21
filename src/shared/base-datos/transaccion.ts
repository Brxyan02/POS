import type pg from "pg";
import type { Consultable } from "./consultable.ts";

const clientesEnTransaccion = new WeakSet<pg.PoolClient>();

export async function conTransaccion<T>(
  base: Consultable,
  trabajo: (cliente: pg.PoolClient) => Promise<T>,
): Promise<T> {
  if ("release" in base) {
    if (!clientesEnTransaccion.has(base)) throw new Error("Se requiere una transacción abierta");
    return trabajo(base);
  }
  const cliente = await base.connect();
  try {
    await cliente.query("BEGIN");
    clientesEnTransaccion.add(cliente);
    const resultado = await trabajo(cliente);
    await cliente.query("COMMIT");
    return resultado;
  } catch (error) {
    await cliente.query("ROLLBACK");
    throw error;
  } finally {
    clientesEnTransaccion.delete(cliente);
    cliente.release();
  }
}
