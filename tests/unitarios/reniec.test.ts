import { describe, expect, it, vi } from "vitest";
import { crearConsultaReniecHttp } from "../../src/clientes/index.ts";

const dni = "00000001";
const url = new URL("https://reniec.example.test/v1/reniec/dni");
const credencialDePrueba = "x".repeat(12);
const datos = {
  document_number: dni, first_name: "Nombre de prueba", first_last_name: "Apellido",
  second_last_name: "De prueba", full_name: "No se conserva",
};

describe("adaptador HTTP de RENIEC", () => {
  it("interpreta el contrato de Decolecta y conserva solo nombres y apellidos", async () => {
    const pedir = vi.fn<typeof fetch>().mockImplementation(() => Promise.resolve(Response.json(datos)));
    const consultar = crearConsultaReniecHttp({ url, token: credencialDePrueba, pedir });
    expect(await consultar(dni)).toEqual({
      tipo: "ENCONTRADO", nombres: "Nombre de prueba", apellidos: "Apellido De prueba",
    });
    const [destino, opciones] = pedir.mock.calls[0] ?? [];
    expect(destino).toEqual(new URL(`${url.href}?numero=${dni}`));
    expect(opciones).toMatchObject({
      headers: { Authorization: `Bearer ${credencialDePrueba}`, "Content-Type": "application/json" },
      redirect: "error",
    });
  });

  it("distingue un 404 de errores transitorios y datos inesperados", async () => {
    const pedir = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ ...datos, document_number: "00000002" }));
    const consultar = crearConsultaReniecHttp({ url, token: credencialDePrueba, pedir });
    expect(await consultar(dni)).toEqual({ tipo: "NO_ENCONTRADO" });
    for (let intento = 0; intento < 3; intento += 1) {
      expect(await consultar(dni)).toEqual({ tipo: "NO_DISPONIBLE" });
    }
  });

  it("trata un tiempo de espera agotado como una caída", async () => {
    const pedir: typeof fetch = (_destino, opciones) => new Promise((_resolver, rechazar) => {
      opciones?.signal?.addEventListener("abort", () => { rechazar(new Error("Tiempo agotado")); });
    });
    const consultar = crearConsultaReniecHttp({ url, token: credencialDePrueba, pedir, tiempoEsperaMs: 10 });
    expect(await consultar(dni)).toEqual({ tipo: "NO_DISPONIBLE" });
  });

  it("rechaza un cuerpo demasiado grande, incluso sin Content-Length", async () => {
    const pedir = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ...datos, extra: "x".repeat(20_000) }));
    const consultar = crearConsultaReniecHttp({ url, token: credencialDePrueba, pedir });
    expect(await consultar(dni)).toEqual({ tipo: "NO_DISPONIBLE" });
  });

  it("rechaza nombres que no se pueden guardar", async () => {
    const pedir = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ...datos, first_name: "Nombre\u0000" }));
    const consultar = crearConsultaReniecHttp({ url, token: credencialDePrueba, pedir });
    expect(await consultar(dni)).toEqual({ tipo: "NO_DISPONIBLE" });
  });
});
