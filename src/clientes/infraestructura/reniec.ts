import { z } from "zod";
import type { ConsultarDni } from "../aplicacion/consultaDni.ts";

const MAX_BYTES = 8_192;
const nombreSeguro = z.string().trim().max(200).refine((nombre) => !nombre.includes("\u0000"));
const respuestaDecolecta = z.object({
  document_number: z.string(),
  first_name: nombreSeguro.refine((nombre) => nombre.length > 0),
  first_last_name: nombreSeguro,
  second_last_name: nombreSeguro,
});

async function leerRespuesta({ body }: Response): Promise<unknown> {
  if (body === null) return undefined;
  const lector = body.getReader();
  const decodificador = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let contenido = "";
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) return JSON.parse(contenido + decodificador.decode()) as unknown;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        await lector.cancel();
        return undefined;
      }
      contenido += decodificador.decode(value, { stream: true });
    }
  } finally {
    lector.releaseLock();
  }
}

export const consultarDniFalso: ConsultarDni = () =>
  Promise.resolve({ tipo: "ENCONTRADO", nombres: "Persona de prueba", apellidos: "Cliente simulado" });

export const consultarDniNoDisponible: ConsultarDni = () => Promise.resolve({ tipo: "NO_DISPONIBLE" });

interface OpcionesReniec {
  url: URL;
  token: string;
  pedir?: typeof fetch;
  tiempoEsperaMs?: number;
}

export function crearConsultaReniecHttp({
  url, token, pedir = fetch, tiempoEsperaMs = 2_000,
}: OpcionesReniec): ConsultarDni {
  return async (dni) => {
    const destino = new URL(url);
    destino.searchParams.set("numero", dni);
    try {
      const respuesta = await pedir(destino, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(tiempoEsperaMs),
      });
      if (!respuesta.ok) {
        await respuesta.body?.cancel();
        return { tipo: respuesta.status === 404 ? "NO_ENCONTRADO" : "NO_DISPONIBLE" };
      }
      const datos = respuestaDecolecta.safeParse(await leerRespuesta(respuesta));
      if (!datos.success || datos.data.document_number !== dni) return { tipo: "NO_DISPONIBLE" };
      const apellidos = [datos.data.first_last_name, datos.data.second_last_name].filter(Boolean).join(" ");
      if (apellidos === "") return { tipo: "NO_DISPONIBLE" };
      return { tipo: "ENCONTRADO", nombres: datos.data.first_name, apellidos };
    } catch {
      return { tipo: "NO_DISPONIBLE" };
    }
  };
}
