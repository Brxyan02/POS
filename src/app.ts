import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import staticFiles from "@fastify/static";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import type pg from "pg";
import { z } from "zod";
import { registrarRutasAuditoria } from "./auditoria/index.ts";
import { registrarRutasCatalogo } from "./catalogo/index.ts";
import {
  consultarDniNoDisponible, crearServicioClientes, registrarReintentosClientes, type ConsultarDni, type ServicioClientes,
} from "./clientes/index.ts";
import { registrarRutasCaja } from "./caja/index.ts";
import { registrarRutasDescuentos } from "./descuentos/index.ts";
import {
  crearAutenticador,
  crearServicioSesiones,
  crearServicioUsuarios,
  registrarRutasIdentidad,
  type ProveedorIdentidad,
} from "./identidad/index.ts";
import { registrarRutasInventario } from "./inventario/index.ts";
import { registrarRutasReportes } from "./reportes/index.ts";
import { ErrorDominio, type CodigoError } from "./shared/errores.ts";
import { registrarRutasVentas } from "./ventas/index.ts";

const ESTADOS: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  PROHIBIDO: 403,
  NO_ENCONTRADO: 404,
  CONFLICTO: 409,
  INVALIDO: 400,
};

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface OpcionesApp {
  pool: pg.Pool;
  proveedor: ProveedorIdentidad | undefined;
  secretoCookie: string;
  origenPublico: string;
  correoAdminInicial: string | undefined;
  minutosInactividad: number;
  ahora?: () => Date;
  consultarDni?: ConsultarDni;
  registrar?: boolean;
  directorioWeb?: string;
}

declare module "fastify" {
  interface FastifyInstance {
    clientes: ServicioClientes;
  }
}

export async function crearApp(opciones: OpcionesApp): Promise<FastifyInstance> {
  const registro = {
    serializers: {
      err: (error: Error & { code?: string; constraint?: string }) => ({
        type: error.name,
        message: error.message,
        stack: error.stack ?? "",
        code: error.code,
        constraint: error.constraint,
      }),
      req: (peticion: FastifyRequest) => ({ method: peticion.method, url: peticion.url.split("?")[0] ?? "" }),
    },
  };
  const app = Fastify({
    logger: opciones.registrar === true ? registro : false,
    trustProxy: opciones.origenPublico.startsWith("https://"),
  });
  await app.register(cookie, { secret: opciones.secretoCookie });
  await app.register(rateLimit, { global: false });

  app.addHook("onRequest", (peticion, _respuesta, siguiente) => {
    const origen = peticion.headers.origin;
    const sitio = peticion.headers["sec-fetch-site"];
    const ajeno =
      (origen !== undefined && origen !== opciones.origenPublico) || sitio === "cross-site" || sitio === "same-site";
    const rechazado = !METODOS_SEGUROS.has(peticion.method) && ajeno;
    siguiente(rechazado ? new ErrorDominio("PROHIBIDO", "Origen no permitido") : undefined);
  });

  app.addHook("onSend", (peticion, respuesta, contenido, siguiente) => {
    if (!peticion.url.startsWith("/imagenes/") || !respuesta.hasHeader("cache-control")) respuesta.header("cache-control", "no-store");
    siguiente(null, contenido);
  });

  app.setErrorHandler((error, peticion, respuesta) => {
    const ruta = peticion.url.split("?")[0];
    if (opciones.directorioWeb !== undefined && peticion.headers.accept?.includes("text/html") === true &&
      (ruta === "/auth/google" || ruta === "/auth/google/callback")) {
      if (!(error instanceof ErrorDominio) && !(error instanceof z.ZodError)) peticion.log.error(error);
      return respuesta.redirect("/?ingreso=no-disponible");
    }
    if (error instanceof ErrorDominio) {
      return respuesta.status(ESTADOS[error.codigo]).send({ codigo: error.codigo, mensaje: error.message });
    }
    if (error instanceof z.ZodError) {
      return respuesta.status(400).send({ codigo: "INVALIDO", mensaje: "Datos inválidos" });
    }
    const estado = (error as { statusCode?: number }).statusCode ?? 500;
    if (estado < 500) return respuesta.status(estado).send({ codigo: "INVALIDO", mensaje: "Solicitud rechazada" });
    peticion.log.error(error);
    return respuesta.status(500).send({ codigo: "INTERNO", mensaje: "Error interno" });
  });

  const ahora = opciones.ahora ?? (() => new Date());
  const sesiones = crearServicioSesiones({
    pool: opciones.pool,
    correoAdminInicial: opciones.correoAdminInicial,
    minutosInactividad: opciones.minutosInactividad,
    ahora,
  });
  const { autenticar, autenticarPendiente } = crearAutenticador(sesiones);

  registrarRutasIdentidad(app, {
    sesiones,
    autenticar,
    autenticarPendiente,
    usuarios: crearServicioUsuarios(opciones.pool),
    proveedor: opciones.proveedor,
    cookieSegura: opciones.origenPublico.startsWith("https://"),
  });
  registrarRutasCatalogo(app, { pool: opciones.pool, autenticar });
  registrarRutasInventario(app, { pool: opciones.pool, autenticar });

  const clientes = crearServicioClientes({
    pool: opciones.pool,
    consultarDni: opciones.consultarDni ?? consultarDniNoDisponible,
    ahora,
  });
  app.decorate("clientes", clientes);
  registrarReintentosClientes(app, clientes);
  registrarRutasCaja(app, { pool: opciones.pool, autenticar });
  registrarRutasDescuentos(app, { pool: opciones.pool, autenticar });
  registrarRutasVentas(app, { pool: opciones.pool, autenticar, clientes, ahora });
  registrarRutasAuditoria(app, { pool: opciones.pool, autenticar });
  registrarRutasReportes(app, { pool: opciones.pool, autenticar, ahora });

  if (opciones.directorioWeb !== undefined) {
    await app.register(staticFiles, {
      root: opciones.directorioWeb, prefix: "/web/", index: false,
    });
    app.get("/", (_peticion, respuesta) => respuesta.sendFile("index.html"));
  }

  return app;
}
