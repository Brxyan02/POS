import { describe, expect, it } from "vitest";
import { crearCsv } from "../../src/reportes/dominio/csv.ts";
import { leerLineas, recuperarItems } from "../../web/src/carrito.ts";
import { cambioLegible, soles } from "../../web/src/formatos.ts";

describe("carrito guardado", () => {
  const articulos = [{ variante: { id: "a" }, disponible: 2 }, { variante: { id: "b" }, disponible: 0 }];

  it("UI-10 recupera las líneas y las ajusta al stock actual", () => {
    const guardado = JSON.stringify([{ varianteId: "a", cantidad: 5 }, { varianteId: "b", cantidad: 1 }, { varianteId: "x", cantidad: 1 }]);
    expect(recuperarItems(leerLineas(guardado), articulos)).toEqual([{ articulo: articulos[0], cantidad: 2 }]);
  });

  it("UI-10 ignora un contenido dañado", () => {
    for (const guardado of [null, "{", "{}", '[{"varianteId":1,"cantidad":1}]', '[{"varianteId":"a","cantidad":-1}]']) {
      expect(leerLineas(guardado)).toEqual([]);
    }
  });
});

describe("montos en soles", () => {
  it("UI-11 muestra en soles los montos de auditoría y deja lo demás igual", () => {
    expect(cambioLegible("precioCentimos", 1050, {})).toEqual(["precio", soles(1050)]);
    expect(cambioLegible("efectivoContado", 200, {})).toEqual(["efectivoContado", soles(200)]);
    expect(cambioLegible("valor", 500, { tipo: "MONTO" })).toEqual(["valor", soles(500)]);
    expect(cambioLegible("valor", 10, { tipo: "PORCENTAJE" })).toEqual(["valor", 10]);
    expect(cambioLegible("stockActual", 7, {})).toEqual(["stockActual", 7]);
  });

  it("REP-07 exporta los montos en soles", () => {
    const csv = crearCsv([{ nombre: "datos", columnas: ["ventas", "totalCentimos", "diferencia"],
      filas: [{ ventas: 2, totalCentimos: 2005, diferencia: -7 }] }]);
    expect(csv).toContain('"seccion","ventas","total","diferencia"');
    expect(csv).toContain('"datos",2,20.05,-0.07');
  });
});
