import { randomBytes } from "node:crypto";
import type { CookieSerializeOptions } from "@fastify/cookie";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ErrorDominio } from "../../shared/errores.ts";
import type { ServicioSesiones } from "../aplicacion/sesiones.ts";
import type { ServicioUsuarios } from "../aplicacion/usuarios.ts";
import { MODOS, ROLES, type CambiosUsuario } from "../dominio/usuario.ts";
import type { Autenticar } from "./autenticacion.ts";
import type { ProveedorIdentidad } from "./google.ts";

const COOKIE_SESION = "sesion";
const COOKIE_OAUTH = "oauth";

const consultaRetorno = z.object({ code: z.string().min(1), state: z.string().min(1) });
const cookieOAuth = z.object({ estado: z.string(), verificador: z.string() });
const cuerpoModo = z.strictObject({ modo: z.enum(MODOS) });
const cuerpoUsuario = z.strictObject({
  correo: z.email(),
  nombre: z.string().trim().min(1).max(120),
  rol: z.enum(ROLES),
});
const cuerpoCambios = z.strictObject({
  nombre: z.string().trim().min(1).max(120).optional(),
  rol: z.enum(ROLES).optional(),
  activo: z.boolean().optional(),
});
const nombreUsuario = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/u);
const clave = z.string().min(1).max(128);
const cuerpoLocal = z.strictObject({
  usuario: nombreUsuario,
  nombre: z.string().trim().min(1).max(120),
  rol: z.enum(ROLES),
});
const cuerpoIngreso = z.strictObject({ usuario: nombreUsuario, clave });
const cuerpoClave = z.strictObject({ actual: clave, nueva: clave });
const parametrosId = z.object({ id: z.uuid() });

export interface OpcionesRutas {
  sesiones: ServicioSesiones;
  usuarios: ServicioUsuarios;
  autenticar: Autenticar;
  autenticarPendiente: Autenticar;
  proveedor: ProveedorIdentidad | undefined;
  cookieSegura: boolean;
}

function sinIndefinidos(datos: z.infer<typeof cuerpoCambios>): CambiosUsuario {
  return {
    ...(datos.nombre !== undefined && { nombre: datos.nombre }),
    ...(datos.rol !== undefined && { rol: datos.rol }),
    ...(datos.activo !== undefined && { activo: datos.activo }),
  };
}

export function registrarRutasIdentidad(app: FastifyInstance, opciones: OpcionesRutas): void {
  const { sesiones, usuarios, autenticar, autenticarPendiente, proveedor, cookieSegura } = opciones;
  const base: CookieSerializeOptions = { httpOnly: true, sameSite: "lax", secure: cookieSegura };
  const limite = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };

  const exigirProveedor = (): ProveedorIdentidad => {
    if (proveedor === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Login de Google no configurado");
    return proveedor;
  };

  app.get("/auth/google", limite, async (_peticion, respuesta) => {
    const estado = randomBytes(16).toString("base64url");
    const { url, verificador } = await exigirProveedor().solicitar(estado);
    respuesta.setCookie(COOKIE_OAUTH, JSON.stringify({ estado, verificador }), {
      ...base,
      path: "/auth",
      maxAge: 600,
      signed: true,
    });
    return respuesta.redirect(url);
  });

  app.get("/auth/google/callback", limite, async (peticion, respuesta) => {
    const { code, state } = consultaRetorno.parse(peticion.query);
    const firmada = peticion.unsignCookie(peticion.cookies.oauth ?? "");
    respuesta.clearCookie(COOKIE_OAUTH, { path: "/auth" });
    if (!firmada.valid) throw new ErrorDominio("NO_AUTENTICADO", "Solicitud de ingreso inválida");
    const guardada = cookieOAuth.parse(JSON.parse(firmada.value));
    if (guardada.estado !== state) throw new ErrorDominio("NO_AUTENTICADO", "Solicitud de ingreso inválida");
    const perfil = await exigirProveedor().canjear(code, guardada.verificador);
    const { token } = await sesiones.iniciar(perfil);
    respuesta.setCookie(COOKIE_SESION, token, { ...base, path: "/" });
    return respuesta.redirect("/");
  });

  const limiteClave = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

  app.post("/auth/clave", limiteClave, async (peticion, respuesta) => {
    const datos = cuerpoIngreso.parse(peticion.body);
    const { token } = await sesiones.iniciarConClave(datos.usuario, datos.clave);
    respuesta.setCookie(COOKIE_SESION, token, { ...base, path: "/" });
    return { ingreso: true };
  });

  app.put("/api/sesion/clave", limiteClave, async (peticion, respuesta) => {
    const { token, usuario } = await autenticarPendiente(peticion);
    const { actual, nueva } = cuerpoClave.parse(peticion.body);
    await sesiones.cambiarClave(token, usuario, actual, nueva);
    return respuesta.status(204).send();
  });

  app.get("/api/sesion", async (peticion) => {
    const { usuario, modo } = await autenticarPendiente(peticion);
    return { usuario, modo };
  });

  app.put("/api/sesion/modo", async (peticion) => {
    const { token, usuario } = await autenticar(peticion);
    const { modo } = cuerpoModo.parse(peticion.body);
    await sesiones.cambiarModo(token, usuario, modo);
    return { usuario, modo };
  });

  app.delete("/api/sesion", async (peticion, respuesta) => {
    const { token, usuario } = await autenticarPendiente(peticion);
    await sesiones.cerrar(token, usuario);
    respuesta.clearCookie(COOKIE_SESION, { path: "/" });
    return respuesta.status(204).send();
  });

  app.get("/api/usuarios", async (peticion) => {
    const { usuario } = await autenticar(peticion);
    return usuarios.listar(usuario);
  });

  app.post("/api/usuarios", async (peticion, respuesta) => {
    const { usuario } = await autenticar(peticion);
    const datos = z.union([cuerpoUsuario, cuerpoLocal]).parse(peticion.body);
    const creado = "correo" in datos ? await usuarios.autorizar(usuario, datos) : await usuarios.crearLocal(usuario, datos);
    return respuesta.status(201).send(creado);
  });

  app.post("/api/usuarios/:id/clave", async (peticion) => {
    const { usuario } = await autenticar(peticion);
    const { id } = parametrosId.parse(peticion.params);
    return usuarios.restablecer(usuario, id);
  });

  app.patch("/api/usuarios/:id", async (peticion) => {
    const { usuario } = await autenticar(peticion);
    const { id } = parametrosId.parse(peticion.params);
    return usuarios.modificar(usuario, id, sinIndefinidos(cuerpoCambios.parse(peticion.body)));
  });
}
