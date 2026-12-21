import type pg from "pg";
import { z } from "zod";
import { crearServicioCaja } from "../src/caja/index.ts";
import { crearServicioCatalogo } from "../src/catalogo/index.ts";
import { consultarDniFalso, crearServicioClientes } from "../src/clientes/index.ts";
import { crearServicioSesiones, crearServicioUsuarios, type Usuario } from "../src/identidad/index.ts";
import { crearServicioInventario } from "../src/inventario/index.ts";
import { crearPool } from "../src/shared/base-datos/pool.ts";
import { conTransaccion } from "../src/shared/base-datos/transaccion.ts";
import { crearServicioVentas } from "../src/ventas/index.ts";

const CATALOGO = [
  ["Computadoras", ["Mini PC Nube", "PC Brisa", "PC Marea", "Portátil Lucero", "Portátil Río"], "configuracion", ["Básica", "Ampliada"], 149_900],
  ["Procesadores", ["Vector Cobre", "Vector Rocío", "Vector Eco", "Vector Risco", "Vector Alfa"], "nucleos", ["4", "8"], 32_900],
  ["Memorias", ["RAM Veta", "RAM Sauce", "RAM Cielo", "RAM Hielo", "RAM Selva"], "capacidad", ["8 GB", "16 GB"], 6_900],
  ["Almacenamiento", ["SSD Prado", "SSD Canto", "SSD Delta", "SSD Senda", "SSD Valle"], "capacidad", ["512 GB", "1 TB"], 12_900],
  ["Monitores", ["Monitor Nexo", "Monitor Faro", "Monitor Alba", "Monitor Duna", "Monitor Loto"], "diagonal", ["24 pulgadas", "27 pulgadas"], 36_900],
  ["Audio", ["Audífonos Perla", "Audífonos Coral", "Parlante Trueno", "Micrófono Nota", "Barra Pulso"], "color", ["Negro", "Gris"], 5_900],
  ["Periféricos", ["Teclado Menta", "Ratón Sombra", "Cámara Iris", "Mando Pico", "Lector Prisma"], "conexion", ["USB-A", "USB-C"], 3_900],
  ["Conectividad", ["Hub Linterna", "Adaptador Pampa", "Cable Isla", "Cargador Cumbre", "Base Atlas"], "color", ["Negro", "Blanco"], 2_900],
] as const;
const ADMIN = z.email().parse(process.env.SEED_ADMIN_EMAIL ?? "demo.admin@baratazo.test");
const CLIENTES = ["00000000", "00000001", "00000002"] as const;
const DIA = 86_400_000;
const HORA = 3_600_000;

class SeedRechazado extends Error {}

function exigirNoProduccion(): void {
  if (process.env.NODE_ENV === "production") throw new SeedRechazado("El seed no se puede ejecutar en producción.");
}

async function crearUsuarios(pool: pg.PoolClient) {
  const sesiones = crearServicioSesiones({ pool, correoAdminInicial: ADMIN, minutosInactividad: 30, ahora: () => new Date() });
  const { usuario: admin, token } = await sesiones.iniciar({ correo: ADMIN, nombre: "Administración Demo" });
  const usuarios = crearServicioUsuarios(pool);
  const cajeros = [
    await usuarios.autorizar(admin, { nombre: "Caja Demo Norte", correo: "demo.norte@baratazo.test", rol: "CAJERO" }),
    await usuarios.autorizar(admin, { nombre: "Caja Demo Sur", correo: "demo.sur@baratazo.test", rol: "CAJERO" }),
  ];
  await sesiones.cerrar(token, admin);
  return { admin, cajeros };
}

async function crearCatalogo(pool: pg.PoolClient, admin: Usuario) {
  const catalogo = crearServicioCatalogo(pool);
  const inventario = crearServicioInventario(pool);
  const variantes = [];
  for (const [categoria, nombres, atributo, opciones, precio] of CATALOGO) {
    const { id: categoriaId } = await catalogo.crearCategoria(admin, categoria);
    for (const [indice, nombre] of nombres.entries()) {
      const producto = await catalogo.crearProducto(admin, {
        categoriaId, nombre, marca: "Taller Ficticio", descripcion: `${nombre}: artículo de catálogo de demostración.`, imagen: null,
      }, opciones.map((valor, opcion) => ({
        atributos: { [atributo]: valor }, precioCentimos: precio + indice * 300 + opcion * 2000,
      })));
      for (const [opcion, variante] of producto.variantes.entries()) {
        await inventario.mover({
          usuarioId: admin.id, tipo: "INGRESO", varianteId: variante.id,
          cantidad: indice === 4 && opcion === 1 ? 3 : 10 + indice + opcion, motivo: "Stock inicial de demostración",
        });
        await inventario.fijarMinimo(admin.id, variante.id, 4);
        variantes.push(variante);
      }
    }
  }
  return variantes;
}

async function crearVentas(
  pool: pg.PoolClient, cajeros: Usuario[], variantes: Awaited<ReturnType<typeof crearCatalogo>>,
) {
  const inicio = Date.now() - 5 * HORA;
  let instante = inicio;
  const ahora = () => new Date(instante);
  const caja = crearServicioCaja(pool, ahora);
  const clientes = crearServicioClientes({ pool, consultarDni: consultarDniFalso, ahora });
  const ventas = crearServicioVentas({ pool, clientes, ahora });
  for (let dia = 5; dia >= 0; dia--) {
    const cajero = cajeros[dia % cajeros.length];
    const primera = variantes[dia * 10];
    const segunda = variantes[dia * 10 + 1];
    const dni = CLIENTES[dia % CLIENTES.length];
    if (cajero === undefined || primera === undefined || segunda === undefined || dni === undefined) {
      throw new Error("Faltan datos de demostración");
    }
    instante = inicio - dia * DIA;
    const sesion = await caja.abrir(cajero.id, 10_000);
    instante += HORA;
    const efectivo = Math.floor(primera.precioCentimos / 2);
    await ventas.cobrar(cajero.id, {
      dni, lineas: [{ varianteId: primera.id, cantidad: 1 }],
      pagos: [
        { metodo: "EFECTIVO", monto: efectivo, recibido: efectivo },
        { metodo: "YAPE", monto: primera.precioCentimos - efectivo },
      ],
    });
    instante += HORA;
    const venta = await ventas.cobrar(cajero.id, {
      dni, lineas: [{ varianteId: segunda.id, cantidad: 1 }],
      pagos: [{ metodo: "TARJETA", monto: segunda.precioCentimos }],
    });
    instante += HORA;
    if (dia === 2) await ventas.anular(cajero.id, venta.id, "Anulación ficticia");
    await caja.cerrar(cajero, sesion.id, sesion.montoInicial + efectivo - (dia === 1 ? 100 : 0));
  }
}

async function ejecutar(): Promise<void> {
  exigirNoProduccion();
  const url = process.env.SEED_DATABASE_URL;
  if (url === undefined || url === "") throw new SeedRechazado("Configura SEED_DATABASE_URL antes de ejecutar el seed.");
  const destino = new URL(url);
  const baseAislada = ["/pos_demo", "/pos_test"].some((prefijo) =>
    destino.pathname === prefijo || destino.pathname.startsWith(`${prefijo}_`));
  if (!["postgres:", "postgresql:"].includes(destino.protocol)
    || !baseAislada || !/^\/[a-z_]+$/u.test(destino.pathname)) {
    throw new SeedRechazado("Usa una base aislada pos_demo o pos_test.");
  }
  const pool = crearPool(destino.href);
  try {
    await conTransaccion(pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock($1)", [4009]);
      const { rows: [base] } = await db.query<{ nombre: string }>("SELECT current_database() AS nombre");
      if (`/${base?.nombre ?? ""}` !== destino.pathname) throw new SeedRechazado("La base activa no coincide con el destino del seed.");
      const { rows: [estado] } = await db.query<{ ocupado: boolean; conUsuarios: boolean }>(
        `SELECT (EXISTS (SELECT 1 FROM productos) OR EXISTS (SELECT 1 FROM ventas)) AS ocupado,
                EXISTS (SELECT 1 FROM usuarios) AS "conUsuarios"`,
      );
      if (estado?.ocupado !== false) throw new SeedRechazado("La base no debe tener productos ni ventas.");
      if (estado.conUsuarios) throw new SeedRechazado("Usa una base de demostración sin usuarios.");
      const { admin, cajeros } = await crearUsuarios(db);
      const variantes = await crearCatalogo(db, admin);
      await crearVentas(db, cajeros, variantes);
    });
  } finally {
    await pool.end();
  }
  process.stdout.write("Datos de demostración creados.\n");
}

try {
  await ejecutar();
} catch (error) {
  process.stderr.write(`${error instanceof SeedRechazado ? error.message : "No se pudieron crear los datos de demostración."}\n`);
  process.exitCode = 1;
}
