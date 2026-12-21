import { describe, expect, it } from "vitest";
import { aCentimos, desdeHoraLima, horaLima } from "../../web/src/formatos.ts";

describe("formatos de la interfaz", () => {
  it("convierte soles a céntimos sin redondear importes incompletos", () => {
    expect(aCentimos(" 12,09 ")).toBe(1209);
    expect(aCentimos("0")).toBe(0);
    expect(() => aCentimos("12.009")).toThrow();
    expect(() => aCentimos("-12")).toThrow();
    expect(() => aCentimos("90071992547410")).toThrow();
  });

  it("conserva el instante en Lima aunque el navegador use otra zona", () => {
    expect(desdeHoraLima("2026-12-19T22:30")).toBe("2026-12-19T22:30:00.000-05:00");
    expect(horaLima("2026-12-20T03:30:00.000Z")).toBe("2026-12-19T22:30:00.000");
    expect(horaLima("2026-12-20T03:30:15.032Z")).toBe("2026-12-19T22:30:15.032");
    expect(desdeHoraLima("")).toBeNull();
  });
});
