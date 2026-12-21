import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { crearApp } from "../src/app.ts";
import { crearServicioCaja } from "../src/caja/index.ts";
import { consultarDniFalso, crearServicioClientes } from "../src/clientes/index.ts";
import type { ProveedorIdentidad, Usuario } from "../src/identidad/index.ts";
import { migrar } from "../src/shared/base-datos/migrar.ts";
import { crearPool } from "../src/shared/base-datos/pool.ts";
import { conTransaccion } from "../src/shared/base-datos/transaccion.ts";
import { cargarArchivoEnv } from "../src/shared/configuracion.ts";
import { desplazarFecha, fechaLima } from "../src/shared/fechasLima.ts";
import { crearServicioVentas } from "../src/ventas/index.ts";

const HOST = "127.0.0.1";
const BASE = "pos_test_demo";
const puerto = Number(process.env.DEMO_PORT ?? 4177);
const cabeceras = { host: `${HOST}:${String(puerto)}` };
const ADMIN = "admin@baratazo.test";
const CAJERO = "cajero@baratazo.test";
const perfiles = new Map([
  ["admin", { correo: ADMIN, nombre: "Admin de demo" }],
  ["cajero", { correo: CAJERO, nombre: "Cajero de demo" }],
]);
const proveedor: ProveedorIdentidad = {
  solicitar: (estado) => Promise.resolve({ url: `/auth/demo?state=${encodeURIComponent(estado)}`, verificador: "demo" }),
  canjear: (codigo) => {
    const perfil = perfiles.get(codigo);
    if (perfil === undefined) return Promise.reject(new Error("Perfil de demostración inválido."));
    return Promise.resolve(perfil);
  },
};
const muestra = [
  { categoria: "Componentes", nombre: "Fury Beast DDR4", marca: "Kingston", variantes: [
    { atributos: { Capacidad: "8 GB" }, precioCentimos: 9900, stock: 12, minimo: 3 },
    { atributos: { Capacidad: "16 GB" }, precioCentimos: 15900, stock: 2, minimo: 3 },
  ] },
  { categoria: "Almacenamiento", nombre: "NV2 M.2", marca: "Kingston", variantes: [
    { atributos: { Capacidad: "500 GB" }, precioCentimos: 14500, stock: 7, minimo: 2 },
    { atributos: { Capacidad: "1 TB" }, precioCentimos: 22900, stock: 4, minimo: 2 },
  ] },
  { categoria: "Periféricos", nombre: "G203 Lightsync", marca: "Logitech", variantes: [
    { atributos: { Color: "Negro" }, precioCentimos: 10900, stock: 9, minimo: 2 },
    { atributos: { Color: "Blanco" }, precioCentimos: 11900, stock: 1, minimo: 2 },
  ] },
];

type Metodo = "EFECTIVO" | "TARJETA" | "YAPE";
interface VentaDemo { dni: string; articulos: number[]; metodos: Metodo[]; anular?: true }
const jornadas: { diasAtras: number; ventas: VentaDemo[] }[] = [
  { diasAtras: 5, ventas: [{ dni: "00000001", articulos: [0], metodos: ["EFECTIVO"] }] },
  { diasAtras: 3, ventas: [
    { dni: "00000002", articulos: [1, 2], metodos: ["TARJETA"] },
    { dni: "00000001", articulos: [3], metodos: ["YAPE"] },
  ] },
  { diasAtras: 2, ventas: [{ dni: "00000003", articulos: [2], metodos: ["EFECTIVO"], anular: true }] },
  { diasAtras: 1, ventas: [{ dni: "00000002", articulos: [0, 3], metodos: ["EFECTIVO", "YAPE"] }] },
];

function exigirEntornoLocal(): void {
  if (process.env.NODE_ENV === "production") throw new Error("La demo no se puede ejecutar con NODE_ENV=production.");
}

async function baseDemo(): Promise<string> {
  const base = process.env.TEST_DATABASE_URL;
  if (base === undefined) throw new Error("Configura TEST_DATABASE_URL y levanta PostgreSQL antes de iniciar la demo.");
  const url = new URL(base);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw new Error("La demo requiere PostgreSQL local.");
  const inicial = crearPool(url.href);
  try {
    const existe = await inicial.query("SELECT 1 FROM pg_database WHERE datname = $1", [BASE]);
    if (existe.rowCount === 0) await inicial.query("CREATE DATABASE pos_test_demo");
  } finally {
    await inicial.end();
  }
  url.pathname = `/${BASE}`;
  return url.href;
}

function elegirPerfil(estado: string): string {
  const botones = [...perfiles].map(([codigo, perfil]) => {
    const consulta = new URLSearchParams({ code: codigo, state: estado });
    return `<a href="/auth/google/callback?${consulta.toString().replaceAll("&", "&amp;")}">${perfil.nombre} <span aria-hidden="true">↗</span></a>`;
  }).join("");
  return `<!doctype html><html lang="es-PE"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Baratazo · Elegir perfil</title>
    <style>
      *{box-sizing:border-box}body{margin:0;background:#f8fafc;color:#0f172a;font:1rem/1.5 system-ui,sans-serif}
      main{width:min(100% - 2rem,32rem);margin:clamp(2rem,12vw,9rem) auto}p{color:#475569}h1{line-height:1.1}
      a{display:flex;justify-content:space-between;margin-top:.7rem;padding:.8rem 1rem;border:1px solid #e2e8f0;background:white;border-radius:.5rem;color:#0f172a;text-decoration:none}
      a:hover{border-color:#2563eb}a:focus-visible{outline:3px solid #2563eb;outline-offset:3px}strong{color:#2563eb;font-size:1.5rem}
    </style>
    <main><strong>baratazo</strong><h1>Elige un perfil de demo</h1><p>Datos ficticios, solo en este equipo.</p>${botones}<a href="/">Volver al inicio</a></main></html>`;
}

async function autenticarDemo(app: FastifyInstance): Promise<string> {
  const inicio = await app.inject({ method: "GET", url: "/auth/google", headers: cabeceras });
  const oauth = inicio.cookies.find(({ name }) => name === "oauth")?.value;
  const state = new URL(inicio.headers.location ?? "/", `http://${HOST}`).searchParams.get("state");
  if (oauth === undefined || state === null) throw new Error("No se pudo iniciar el proveedor de demo.");
  const consulta = new URLSearchParams({ code: "admin", state });
  const retorno = await app.inject({ method: "GET", url: `/auth/google/callback?${consulta.toString()}`, cookies: { oauth }, headers: cabeceras });
  const sesion = retorno.cookies.find(({ name }) => name === "sesion")?.value;
  if (retorno.statusCode !== 302 || sesion === undefined) throw new Error("No se pudo entrar como administrador de demo.");
  return sesion;
}

interface Identificador { id: string }
interface ProductoSemilla extends Identificador { variantes: Identificador[] }

async function sembrar(app: FastifyInstance, pool: pg.Pool): Promise<void> {
  await conTransaccion(pool, async (db) => {
    for (const [correo, nombre, rol] of [[ADMIN, "Admin de demo", "ADMIN"], [CAJERO, "Cajero de demo", "CAJERO"]]) {
      await db.query(`INSERT INTO usuarios (correo, nombre, rol) VALUES ($1, $2, $3)
        ON CONFLICT (correo) DO UPDATE SET rol = EXCLUDED.rol, activo = true`, [correo, nombre, rol]);
    }
  });
  const sesion = await autenticarDemo(app);
  async function llamar<T>(method: "GET" | "POST" | "PATCH", url: string, payload?: object): Promise<T> {
    const respuesta = await app.inject({ method, url, headers: cabeceras, cookies: { sesion }, ...(payload !== undefined && { payload }) });
    if (respuesta.statusCode >= 400) throw new Error(`Falló la preparación de datos de demo (${String(respuesta.statusCode)}).`);
    return respuesta.json<T>();
  }
  try {
    for (const producto of muestra) {
      const existentes = await llamar<{ datos: { nombre: string }[] }>("GET",
        `/api/productos?incluirInactivos=true&q=${encodeURIComponent(producto.nombre)}`);
      if (existentes.datos.some((fila) => fila.nombre === producto.nombre)) continue;
      const categorias = await llamar<{ datos: (Identificador & { nombre: string })[] }>("GET", `/api/categorias?q=${encodeURIComponent(producto.categoria)}`);
      const categoria = categorias.datos.find((fila) => fila.nombre === producto.categoria)
        ?? await llamar<Identificador>("POST", "/api/categorias", { nombre: producto.categoria });
      const creado = await llamar<ProductoSemilla>("POST", "/api/productos", {
        nombre: producto.nombre, marca: producto.marca, categoriaId: categoria.id, descripcion: "Producto de demostración.",
        variantes: producto.variantes.map(({ atributos, precioCentimos }) => ({ atributos, precioCentimos })),
      });
      for (const [i, variante] of creado.variantes.entries()) {
        const datos = producto.variantes.at(i);
        if (datos === undefined) throw new Error("Falta una variante de demostración.");
        const recurso = `/api/inventario/${variante.id}`;
        await llamar("POST", `${recurso}/ingresos`, { cantidad: datos.stock, motivo: "Stock inicial de demo" });
        await llamar("PATCH", `${recurso}/minimo`, { stockMinimo: datos.minimo });
      }
    }
  } finally {
    await app.inject({ method: "DELETE", url: "/api/sesion", cookies: { sesion }, headers: cabeceras });
  }
}

async function sembrarVentas(pool: pg.Pool): Promise<void> {
  const { rows: usuarios } = await pool.query<Usuario>(
    "SELECT id, correo, nombre, rol, activo FROM usuarios WHERE correo = $1", [CAJERO],
  );
  const cajero = usuarios[0];
  if (cajero === undefined) throw new Error("Falta el cajero de demo.");
  const ocupada = await pool.query(
    "SELECT 1 FROM ventas UNION ALL SELECT 1 FROM sesiones_caja WHERE usuario_id = $1 AND estado = 'ABIERTA' LIMIT 1", [cajero.id],
  );
  if (ocupada.rowCount !== 0) return;
  const { rows: variantes } = await pool.query<{ id: string }>(
    `SELECT v.id FROM variantes v JOIN productos p ON p.id = v.producto_id
      WHERE p.nombre = ANY($1::text[]) AND p.activo AND v.activo AND v.stock_actual >= 3 ORDER BY v.sku LIMIT 4`,
    [muestra.map(({ nombre }) => nombre)],
  );
  if (variantes.length < 4) return;
  const hoy = fechaLima(new Date());
  let instante = new Date();
  const ahora = () => instante;
  const caja = crearServicioCaja(pool, ahora);
  const ventas = crearServicioVentas({ pool, ahora, clientes: crearServicioClientes({ pool, consultarDni: consultarDniFalso, ahora }) });
  for (const { diasAtras, ventas: delDia } of jornadas) {
    instante = new Date(`${desplazarFecha(hoy, -diasAtras)}T15:00:00-05:00`);
    const sesion = await caja.abrir(cajero.id, 10_000);
    for (const { dni, articulos, metodos, anular } of delDia) {
      const lineas = articulos.map((indice) => {
        const variante = variantes.at(indice);
        if (variante === undefined) throw new Error("Falta una variante de demostración.");
        return { varianteId: variante.id, cantidad: 1 };
      });
      const { totalCentimos } = await ventas.cotizar(dni, lineas);
      const parte = Math.floor(totalCentimos / metodos.length);
      const pagos = metodos.map((metodo, i) => ({
        metodo, monto: i === 0 ? totalCentimos - parte * (metodos.length - 1) : parte,
      }));
      const venta = await ventas.cobrar(cajero.id, { dni, lineas, pagos });
      if (anular === true) await ventas.anular(cajero.id, venta.id, "El cliente cambió de modelo (demo)");
    }
    const { efectivoEsperado } = await caja.consultar(cajero, sesion.id);
    await caja.cerrar(cajero, sesion.id, efectivoEsperado);
  }
}

exigirEntornoLocal();
cargarArchivoEnv();
exigirEntornoLocal();
if (!Number.isInteger(puerto) || puerto < 1024 || puerto > 65_535) throw new Error("DEMO_PORT no es un puerto local válido.");
const origen = `http://${cabeceras.host}`;
const base = await baseDemo();
await migrar(base, "up");
if (spawnSync("pnpm", ["build:web"], { stdio: "inherit" }).status !== 0) throw new Error("No se pudo compilar la interfaz web.");
const pool = crearPool(base);
const app = await crearApp({
  pool, proveedor, consultarDni: consultarDniFalso, secretoCookie: randomBytes(32).toString("base64url"),
  origenPublico: origen, correoAdminInicial: undefined, minutosInactividad: 60,
  directorioWeb: fileURLToPath(new URL("../web/dist", import.meta.url)),
});
app.addHook("onRequest", (peticion, respuesta, siguiente) => {
  if (peticion.headers.host !== cabeceras.host) {
    void respuesta.code(403).send("Abre la demo en su dirección local.");
    return;
  }
  siguiente();
});
app.get<{ Querystring: { state?: string } }>("/auth/demo", (peticion, respuesta) => {
  const estado = peticion.query.state;
  if (typeof estado !== "string" || !/^[A-Za-z0-9_-]{22}$/u.test(estado)) return respuesta.redirect("/");
  return respuesta.header("referrer-policy", "no-referrer").type("text/html").send(elegirPerfil(estado));
});
const cerrar = async () => { await app.close(); await pool.end(); };
try {
  await sembrar(app, pool);
  await sembrarVentas(pool);
  await app.listen({ host: HOST, port: puerto });
  for (const senal of ["SIGINT", "SIGTERM"]) process.once(senal, () => { void cerrar(); });
  process.stdout.write(`Baratazo demo: ${origen}\n`);
} catch (error) {
  await cerrar();
  throw error;
}
