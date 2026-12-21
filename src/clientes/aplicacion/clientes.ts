import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { validarDni, type Cliente } from "../dominio/cliente.ts";
import * as repositorio from "../infraestructura/repositorioClientes.ts";
import type { ConsultarDni, ResultadoConsultaDni } from "./consultaDni.ts";

const MINUTO_MS = 60_000;
const ESPERA_REINTENTO_MS = 15 * MINUTO_MS;
const ESPERA_NO_RECONOCIDO_MS = 24 * 60 * MINUTO_MS;
const TAMANO_LOTE = 5;

interface OpcionesClientes {
  pool: Consultable;
  consultarDni: ConsultarDni;
  ahora: () => Date;
  limitePorMinuto?: number;
}

type ClienteAsegurado = Cliente & { aviso?: "DNI_NO_RECONOCIDO" };

function conAviso({ dniNoReconocido, ...cliente }: Cliente & { dniNoReconocido: boolean }): ClienteAsegurado {
  return dniNoReconocido ? { ...cliente, aviso: "DNI_NO_RECONOCIDO" } : cliente;
}

export function crearServicioClientes({ pool, consultarDni, ahora, limitePorMinuto = 10 }: OpcionesClientes) {
  const consultas: number[] = [];
  const enCurso = new Map<string, Promise<ClienteAsegurado>>();
  const limiteCaja = limitePorMinuto - Math.min(TAMANO_LOTE, Math.floor(limitePorMinuto / 2));

  function tieneCupo(instante: Date, reintento: boolean): boolean {
    const desde = instante.getTime() - MINUTO_MS;
    while ((consultas.at(0) ?? Infinity) <= desde) consultas.shift();
    return consultas.length < (reintento ? limitePorMinuto : limiteCaja);
  }

  async function consultar(dni: string, reintento: boolean): Promise<{ resultado: ResultadoConsultaDni; instante: Date } | undefined> {
    const instante = ahora();
    if (!tieneCupo(instante, reintento)) return undefined;
    consultas.push(instante.getTime());
    return { resultado: await consultarDni(dni), instante };
  }

  async function obtenerOActualizar(dni: string, reintentarDesde?: Date): Promise<ClienteAsegurado> {
    const anterior = await repositorio.buscar(pool, dni);
    if (anterior !== undefined) {
      if (anterior.estado === "VERIFICADO" || reintentarDesde === undefined) return conAviso(anterior);
      if (anterior.ultimaConsultaEn !== null && anterior.ultimaConsultaEn > reintentarDesde) return conAviso(anterior);
    }
    const consulta = await consultar(dni, reintentarDesde !== undefined);
    if (consulta === undefined && anterior !== undefined) return conAviso(anterior);

    const datos = consulta?.resultado.tipo === "ENCONTRADO" ? consulta.resultado : undefined;
    const cliente = await repositorio.guardarConsulta(pool, {
      dni,
      nombres: datos?.nombres ?? null,
      apellidos: datos?.apellidos ?? null,
      estado: datos === undefined ? "PENDIENTE" : "VERIFICADO",
      ultimaConsultaEn: consulta?.instante ?? null,
      dniNoReconocido: consulta?.resultado.tipo === "NO_ENCONTRADO",
    });
    return conAviso(cliente);
  }

  async function procesar(dni: string, reintentarDesde?: Date): Promise<ClienteAsegurado> {
    const existente = enCurso.get(dni);
    if (existente !== undefined) return existente;
    const trabajo = obtenerOActualizar(dni, reintentarDesde);
    enCurso.set(dni, trabajo);
    try {
      return await trabajo;
    } finally {
      enCurso.delete(dni);
    }
  }

  return {
    async asegurarCliente(dni: string): Promise<ClienteAsegurado> {
      return procesar(validarDni(dni));
    },

    async reintentarPendientes(): Promise<void> {
      const instante = ahora();
      if (!tieneCupo(instante, true)) return;
      const desde = new Date(instante.getTime() - ESPERA_REINTENTO_MS);
      const pendientes = await repositorio.listarPendientes(pool, {
        desde,
        desdeNoReconocidos: new Date(instante.getTime() - ESPERA_NO_RECONOCIDO_MS),
        limite: TAMANO_LOTE,
      });
      for (const { dni } of pendientes) {
        if (!tieneCupo(ahora(), true)) break;
        await procesar(dni, desde);
      }
    },
  };
}

export type ServicioClientes = ReturnType<typeof crearServicioClientes>;
