import { randomUUID } from "node:crypto";
import type pg from "pg";
import { registrarEvento } from "../../auditoria/index.ts";
import { exigirSesionCajaAbierta, registrarPagosVenta, registrarReembolsoAnulacion } from "../../caja/index.ts";
import { bloquearVariantesParaVenta, obtenerVariantes } from "../../catalogo/index.ts";
import { buscarCliente, type Cliente, type ServicioClientes } from "../../clientes/index.ts";
import { calcularDescuentoVenta } from "../../descuentos/index.ts";
import { esUsuarioActivoBloqueando, nombresDeUsuarios, type Usuario } from "../../identidad/index.ts";
import { descontarStockVenta, devolverStockAnulacion } from "../../inventario/index.ts";
import type { Consultable } from "../../shared/base-datos/consultable.ts";
import { conTransaccion } from "../../shared/base-datos/transaccion.ts";
import { ErrorDominio } from "../../shared/errores.ts";
import { CobroRepetido, cotizarVenta, liquidarVenta, type ClienteVenta, type LineaSolicitada, type PagoSolicitado, type Venta } from "../dominio/venta.ts";
import * as ventas from "../infraestructura/repositorioVentas.ts";

interface DatosCobro {
  dni: string;
  lineas: readonly LineaSolicitada[];
  pagos: readonly PagoSolicitado[];
  solicitudId?: string | undefined;
}

interface OpcionesVentas {
  pool: Consultable;
  clientes: ServicioClientes;
  ahora: () => Date;
}

function presentarCliente(cliente: Cliente): ClienteVenta {
  const { dni, estado, nombres, apellidos } = cliente;
  if (estado === "PENDIENTE") return { dni, estado };
  if (nombres === null || apellidos === null) throw new Error("Faltan los datos verificados del cliente");
  return { dni, estado, nombres, apellidos };
}

function alcanceLectura(actor: Usuario): string | null {
  return actor.rol === "ADMIN" ? null : actor.id;
}

async function exigirActorActivo(db: pg.PoolClient, id: string): Promise<void> {
  if (!await esUsuarioActivoBloqueando(db, id)) throw new ErrorDominio("PROHIBIDO", "El usuario no está activo");
}

async function cotizar(
  db: pg.PoolClient,
  solicitadas: readonly LineaSolicitada[],
  leer: typeof obtenerVariantes = bloquearVariantesParaVenta,
) {
  const ids = solicitadas.map(({ varianteId }) => varianteId);
  if (new Set(ids).size !== ids.length) throw new ErrorDominio("INVALIDO", "Cada variante debe ir en una sola línea");
  const variantes = new Map((await leer(db, ids)).map((variante) => [variante.id, variante]));
  return solicitadas.map((linea) => {
    const variante = variantes.get(linea.varianteId);
    if (variante === undefined) throw new ErrorDominio("NO_ENCONTRADO", "Variante no encontrada");
    if (!variante.activo) throw new ErrorDominio("CONFLICTO", "No se puede vender un producto o variante inactivo");
    return { ...linea, nombre: variante.productoNombre, sku: variante.sku, precioUnitarioCentimos: variante.precioCentimos };
  });
}

async function auditarDescuentos(db: pg.PoolClient, venta: Pick<Venta, "id" | "vendedorId" | "lineas" | "descuentoVenta">) {
  const evento = { usuarioId: venta.vendedorId, accion: "VENTA_DESCUENTO_APLICADO", entidad: "venta", entidadId: venta.id };
  if (venta.descuentoVenta !== null) {
    await registrarEvento(db, { ...evento, nuevo: { objetivo: "VENTA", ...venta.descuentoVenta } });
  }
  for (const { descuento, varianteId } of venta.lineas) {
    if (descuento !== null) await registrarEvento(db, { ...evento, nuevo: { objetivo: "ITEM", varianteId, ...descuento } });
  }
}

export function crearServicioVentas({ pool, clientes, ahora }: OpcionesVentas) {
  async function listar(actor: Usuario, consulta: ventas.ConsultaVentas) {
    const pagina = await ventas.listar(pool, alcanceLectura(actor), consulta);
    const nombres = await nombresDeUsuarios(pool, pagina.datos.flatMap(({ vendedorId, anuladorId }) =>
      anuladorId === null ? [vendedorId] : [vendedorId, anuladorId]));
    const datos = pagina.datos.map(({ anuladorId, ...venta }) => ({
      ...venta,
      vendedorNombre: nombres.get(venta.vendedorId) ?? null,
      anuladorNombre: anuladorId === null ? null : nombres.get(anuladorId) ?? null,
    }));
    return { ...pagina, datos };
  }

  async function consultar(actor: Usuario, id: string) {
    const { dni, ...cabecera } = await ventas.cabecera(pool, id, alcanceLectura(actor));
    const [cliente, lineas, pagos] = await Promise.all([
      buscarCliente(pool, dni),
      ventas.lineas(pool, id),
      ventas.pagos(pool, id),
    ]);
    if (cliente === undefined) throw new Error("No se encontró el cliente de la venta");
    const { anulacion, vendedorId } = cabecera;
    const nombres = await nombresDeUsuarios(pool, anulacion === null ? [vendedorId] : [vendedorId, anulacion.usuarioId]);
    return {
      ...cabecera, cliente: presentarCliente(cliente), lineas, pagos,
      vendedorNombre: nombres.get(vendedorId) ?? null,
      anulacion: anulacion === null ? null : { ...anulacion, usuarioNombre: nombres.get(anulacion.usuarioId) ?? null },
    };
  }

  return {
    listar,
    consultar,

    cotizar(dni: string, lineas: readonly LineaSolicitada[]) {
      return conTransaccion(pool, async (db) => {
        const cotizadas = await cotizar(db, lineas, obtenerVariantes);
        const descuento = await calcularDescuentoVenta(db, { lineas: cotizadas, dni, instante: ahora() });
        return cotizarVenta(cotizadas, descuento);
      });
    },

    async comprobante(actor: Usuario, id: string) {
      const venta = await consultar(actor, id);
      return {
        ...venta,
        numero: `${venta.serie}-${String(venta.correlativo)}`,
        nota: "Comprobante interno sin validez tributaria",
      };
    },

    async cobrar(vendedorId: string, solicitud: DatosCobro) {
      const { dni, solicitudId } = solicitud;
      if (solicitudId !== undefined) {
        const existente = await ventas.buscarSolicitud(pool, vendedorId, solicitudId);
        if (existente !== undefined) throw new CobroRepetido(existente);
      }
      await conTransaccion(pool, (db) => exigirSesionCajaAbierta(db, vendedorId));
      const cliente = await clientes.asegurarCliente(solicitud.dni);
      const id = randomUUID();
      return conTransaccion(pool, async (db) => {
        await exigirActorActivo(db, vendedorId);
        const { id: sesionCajaId } = await exigirSesionCajaAbierta(db, vendedorId);
        if (solicitudId !== undefined) {
          const existente = await ventas.buscarSolicitud(db, vendedorId, solicitudId);
          if (existente !== undefined) throw new CobroRepetido(existente);
        }
        const cotizadas = await cotizar(db, solicitud.lineas);
        const ocurridaEn = ahora();
        const descuento = await calcularDescuentoVenta(db, { lineas: cotizadas, dni, instante: ocurridaEn });
        const liquidacion = liquidarVenta(cotizadas, descuento, solicitud.pagos);
        await descontarStockVenta(db, { ventaId: id, usuarioId: vendedorId, lineas: liquidacion.lineas });
        await registrarPagosVenta(db, { usuarioId: vendedorId, sesionCajaId, ventaId: id, pagos: liquidacion.pagos });
        const resumen = await ventas.insertar(db, { id, vendedorId, sesionCajaId, dni, solicitudId, ocurridaEn, ...liquidacion });
        await registrarEvento(db, {
          usuarioId: vendedorId, accion: "VENTA_COMPLETADA", entidad: "venta", entidadId: id,
          nuevo: {
            estado: resumen.estado, sesionCajaId, serie: resumen.serie, correlativo: resumen.correlativo,
            totalCentimos: resumen.totalCentimos,
          },
        });
        await auditarDescuentos(db, { ...resumen, ...liquidacion });
        return { ...resumen, ...liquidacion, cliente: presentarCliente(cliente), anulacion: null, aviso: cliente.aviso };
      });
    },

    anular(usuarioId: string, id: string, motivo: string) {
      return conTransaccion(pool, async (db) => {
        await exigirActorActivo(db, usuarioId);
        const venta = await ventas.bloquear(db, id);
        if (venta.estado !== "COMPLETADA") throw new ErrorDominio("CONFLICTO", "La venta ya está anulada");
        const { sesionCajaId, monto } = await registrarReembolsoAnulacion(db, { usuarioId, ventaId: id });
        await devolverStockAnulacion(db, { usuarioId, ventaId: id, motivo: "Anulación de venta" });
        const anulacion = { usuarioId, sesionCajaId, motivo, ocurridaEn: ahora() };
        await ventas.insertarAnulacion(db, id, anulacion);
        await registrarEvento(db, {
          usuarioId, accion: "VENTA_ANULADA", entidad: "venta", entidadId: id,
          anterior: { estado: venta.estado },
          nuevo: { estado: "ANULADA", vendedorId: venta.vendedorId, sesionCajaId, reembolsoEfectivo: monto },
        });
        return { id, estado: "ANULADA" as const, anulacion, reembolsoEfectivo: monto };
      });
    },
  };
}
