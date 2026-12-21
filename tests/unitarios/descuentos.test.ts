import { describe, expect, it } from "vitest";
import { calcularDescuento } from "../../src/descuentos/dominio/calculo.ts";

describe("cálculo de descuentos", () => {
  it("DES-08 rechaza la misma variante repartida en varias líneas", () => {
    const linea = { varianteId: "a1b2c3d4-0000-4000-8000-000000000001", cantidad: 1, precioUnitarioCentimos: 1001 };
    const repetidas = [linea, { ...linea, varianteId: linea.varianteId.toUpperCase() }];
    expect(() => calcularDescuento(repetidas, [])).toThrow("una sola línea");
  });
});
