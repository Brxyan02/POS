import type { FastifyInstance } from "fastify";
import type { ServicioClientes } from "../aplicacion/clientes.ts";

const INTERVALO_REINTENTO_MS = 60_000;

export function registrarReintentosClientes(app: FastifyInstance, clientes: ServicioClientes): void {
  let reintento: Promise<void> | undefined;
  const intervalo = setInterval(() => {
    reintento ??= clientes.reintentarPendientes()
      .catch(() => { app.log.error("No se pudo reintentar la verificación de clientes"); })
      .finally(() => { reintento = undefined; });
  }, INTERVALO_REINTENTO_MS).unref();

  app.addHook("onClose", async () => {
    clearInterval(intervalo);
    await reintento;
  });
}
