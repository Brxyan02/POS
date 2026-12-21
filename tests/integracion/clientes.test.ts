import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearServicioClientes, type ConsultarDni } from "../../src/clientes/index.ts";
import { crearPool } from "../../src/shared/base-datos/pool.ts";
import { crearAppDePrueba, limpiarBase } from "../ayudas/app.ts";

const pool = crearPool(process.env.TEST_DATABASE_URL ?? "");
const dni = "00000001";
const otroDni = "00000002";
const datos = { nombres: "Nombre de prueba", apellidos: "Apellido de prueba" };
const encontrado = { tipo: "ENCONTRADO", ...datos } as const;
const consulta = vi.fn<ConsultarDni>();
const inicio = new Date("2026-01-01T12:00:00Z");
let reloj: Date;
let app: Awaited<ReturnType<typeof crearAppDePrueba>>;

const asegurar = (valor = dni) => app.clientes.asegurarCliente(valor);

const obtenerFila = async () => {
  const { rows } = await pool.query<Record<string, unknown>>("SELECT * FROM clientes WHERE dni = $1", [dni]);
  return rows[0];
};

beforeEach(async () => {
  reloj = inicio;
  consulta.mockReset().mockResolvedValue(encontrado);
  await limpiarBase(pool);
  app = await crearAppDePrueba(pool, () => reloj, consulta);
});

afterEach(async () => app.close());
afterAll(async () => pool.end());

describe("clientes", () => {
  it("CLI-01 crea un cliente VERIFICADO para un DNI nuevo", async () => {
    expect(await asegurar()).toEqual({ dni, estado: "VERIFICADO", ...datos, ultimaConsultaEn: inicio });
    expect(await obtenerFila()).toMatchObject({ dni, estado: "VERIFICADO", ...datos, ultima_consulta_en: inicio });
  });

  it("CLI-02 reutiliza un cliente VERIFICADO sin volver a consultar", async () => {
    const respuestas = await Promise.all([asegurar(), asegurar()]);
    const posterior = await asegurar();
    expect(respuestas).toEqual([posterior, posterior]);
    expect(posterior).toMatchObject({ estado: "VERIFICADO" });
    expect(consulta).toHaveBeenCalledExactlyOnceWith(dni);
  });

  it("CLI-03 permite continuar con un cliente PENDIENTE ante una caída", async () => {
    consulta.mockResolvedValue({ tipo: "NO_DISPONIBLE" });
    expect(await asegurar()).toMatchObject({ dni, estado: "PENDIENTE", nombres: null, apellidos: null });
    expect(await obtenerFila()).toMatchObject({ estado: "PENDIENTE", ultima_consulta_en: inicio });
  });

  it("CLI-04 actualiza los PENDIENTE al reintentar cuando RENIEC responde", async () => {
    consulta.mockResolvedValueOnce({ tipo: "NO_DISPONIBLE" });
    await asegurar();
    await app.clientes.reintentarPendientes();
    expect(consulta).toHaveBeenCalledTimes(1);
    reloj = new Date(inicio.getTime() + 15 * 60_000);
    await app.clientes.reintentarPendientes();
    expect(await obtenerFila()).toMatchObject({ estado: "VERIFICADO", ...datos, ultima_consulta_en: reloj });
    await app.clientes.reintentarPendientes();
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("CLI-05 rechaza DNIs que no tienen exactamente 8 dígitos sin consultar", async () => {
    for (const invalido of ["0000000", "000000001", "0000000a", "00000001\n"]) {
      await expect(asegurar(invalido)).rejects.toMatchObject({ codigo: "INVALIDO" });
    }
    expect(consulta).not.toHaveBeenCalled();
  });

  it("CLI-06 conserva PENDIENTE un DNI desconocido y avisa al cajero", async () => {
    consulta.mockResolvedValue({ tipo: "NO_ENCONTRADO" });
    for (let intento = 0; intento < 2; intento += 1) {
      expect(await asegurar()).toMatchObject({ dni, estado: "PENDIENTE", aviso: "DNI_NO_RECONOCIDO" });
    }
    expect(consulta).toHaveBeenCalledExactlyOnceWith(dni);
    expect(await obtenerFila()).toMatchObject({ estado: "PENDIENTE", nombres: null, apellidos: null });
  });

  it.todo("CLI-07 consulta el historial de compras por DNI cuando exista ventas");

  it("CLI-08 deja PENDIENTE sin llamar a RENIEC al agotar el límite de consultas", async () => {
    const servicio = crearServicioClientes({ pool, consultarDni: consulta, ahora: () => reloj, limitePorMinuto: 1 });
    expect((await servicio.asegurarCliente(dni)).estado).toBe("VERIFICADO");
    expect(await servicio.asegurarCliente(otroDni)).toMatchObject({
      dni: otroDni, estado: "PENDIENTE", ultimaConsultaEn: null,
    });
    await servicio.reintentarPendientes();
    expect(consulta).toHaveBeenCalledExactlyOnceWith(dni);
    reloj = new Date(inicio.getTime() + 60_000);
    await servicio.reintentarPendientes();
    expect((await servicio.asegurarCliente(otroDni)).estado).toBe("VERIFICADO");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("no expone el alta del cliente como operación HTTP independiente", async () => {
    const respuesta = await app.inject({ method: "POST", url: "/api/clientes", payload: { dni } });
    expect(respuesta.statusCode).toBe(404);
    expect(consulta).not.toHaveBeenCalled();
  });

  it("reserva capacidad para reintentos aunque se agote el cupo de caja", async () => {
    const servicio = crearServicioClientes({ pool, consultarDni: consulta, ahora: () => reloj, limitePorMinuto: 2 });
    consulta.mockResolvedValueOnce({ tipo: "NO_DISPONIBLE" });
    await servicio.asegurarCliente(dni);
    reloj = new Date(inicio.getTime() + 15 * 60_000);
    await servicio.asegurarCliente(otroDni);
    await servicio.asegurarCliente("00000003");
    await servicio.reintentarPendientes();
    expect((await servicio.asegurarCliente("00000003")).estado).toBe("VERIFICADO");
    expect(consulta.mock.calls).toEqual([[dni], [otroDni], ["00000003"]]);
  });

  it("espera un día antes de reintentar un DNI no reconocido", async () => {
    const servicio = crearServicioClientes({ pool, consultarDni: consulta, ahora: () => reloj });
    consulta.mockResolvedValueOnce({ tipo: "NO_ENCONTRADO" });
    await servicio.asegurarCliente(dni);
    reloj = new Date(inicio.getTime() + 60 * 60_000);
    await servicio.reintentarPendientes();
    expect(consulta).toHaveBeenCalledTimes(1);
    reloj = new Date(inicio.getTime() + 24 * 60 * 60_000);
    await servicio.reintentarPendientes();
    expect(consulta).toHaveBeenCalledTimes(2);
  });
});
