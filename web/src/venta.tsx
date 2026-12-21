import { useEffect, useRef, useState, type SubmitEvent } from "react";
import {
  api, ErrorApi, mensajeError, useColeccion, type Comprobante, type Cotizacion, type MetodoPago, type Producto, type Stock,
  type VarianteCatalogo, type Categoria,
} from "./api.ts";
import { leerLineas, recuperarItems } from "./carrito.ts";
import { DialogoComprobante } from "./comprobante.tsx";
import { aCentimos, nombreMetodo, soles } from "./formatos.ts";
import { Buscar, Campo, Cargando, Icon, Paginar, Titulo, useFiltro } from "./ui.tsx";

const METODOS: MetodoPago[] = ["EFECTIVO", "TARJETA", "YAPE"];
type Forma = MetodoPago | "MIXTO";
interface Articulo { variante: VarianteCatalogo; producto: Producto | undefined; disponible: number; descripcion: string }
interface Item { articulo: Articulo; cantidad: number }

function importe(texto: string): number | null {
  if (texto.trim() === "") return 0;
  try { return aCentimos(texto); } catch { return null; }
}

function Imagen({ imagen }: { imagen: string | null }) {
  const [rota, fallar] = useState(false);
  return <span className="foto">{imagen === null || rota ? <Icon nombre="chip" />
    : <img src={imagen} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => { fallar(true); }} />}</span>;
}

function useCotizacion(dni: string, items: Item[], revision: number) {
  const lineas = items.map(({ articulo, cantidad }) => ({ varianteId: articulo.variante.id, cantidad }));
  const cuerpo = /^\d{8}$/u.test(dni) && lineas.length > 0 ? JSON.stringify({ dni, lineas }) : "";
  const clave = `${String(revision)}:${cuerpo}`;
  const [carga, cambiar] = useState<{ clave: string; datos?: Cotizacion; error?: string }>();
  useEffect(() => {
    if (cuerpo === "") return;
    const control = new AbortController();
    void api<Cotizacion>("/api/ventas/cotizacion", "POST", JSON.parse(cuerpo), control.signal).then(
      (datos) => { if (!control.signal.aborted) cambiar({ clave, datos }); },
      (e: unknown) => { if (!control.signal.aborted) cambiar({ clave, error: mensajeError(e) }); },
    );
    return () => { control.abort(); };
  }, [clave, cuerpo]);
  return { pedida: cuerpo !== "", ...(cuerpo !== "" && carga?.clave === clave ? carga : {}) };
}

function leerPendiente(guardado: string | null): { solicitudId: string; cuerpo: string } | undefined {
  if (guardado === null) return undefined;
  try {
    const dato: unknown = JSON.parse(guardado);
    if (typeof dato === "object" && dato !== null && "solicitudId" in dato && "cuerpo" in dato
      && typeof dato.solicitudId === "string" && typeof dato.cuerpo === "string") {
      return { solicitudId: dato.solicitudId, cuerpo: dato.cuerpo };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function Cobro({ usuarioId, items, cambiarItems, ocupar, alCobrar, ocupado }: {
  usuarioId: string; items: Item[]; cambiarItems: (items: Item[]) => void; ocupado: boolean; ocupar: (valor: boolean) => void;
  alCobrar: (ventaId: string, aviso: string) => void;
}) {
  const [dni, escribirDni] = useState("");
  const [forma, elegir] = useState<Forma>("EFECTIVO");
  const [partes, repartir] = useState<ReadonlyMap<MetodoPago, string>>(new Map());
  const [recibido, recibir] = useState("");
  const [error, fallar] = useState("");
  const [revision, recotizar] = useState(0);
  const enCurso = useRef(false);
  const cotizacion = useCotizacion(dni, items, revision);
  const subtotal = cotizacion.datos?.lineas.reduce((suma, linea) => suma + linea.precioUnitarioCentimos * linea.cantidad, 0)
    ?? items.reduce((suma, { articulo, cantidad }) => suma + articulo.variante.precioCentimos * cantidad, 0);
  const total = cotizacion.datos?.totalCentimos;
  const montos = new Map(METODOS.map((m) => [m, forma === "MIXTO" ? importe(partes.get(m) ?? "") : forma === m ? total ?? 0 : 0]));
  const efectivo = montos.get("EFECTIVO") ?? 0;
  const invalido = [...montos.values()].includes(null);
  const asignado = [...montos.values()].reduce<number>((suma, monto) => suma + (monto ?? 0), 0);
  const entregado = recibido.trim() === "" ? efectivo : importe(recibido);
  const vuelto = entregado === null ? null : entregado - efectivo;
  const falta = total === undefined ? 0 : total - asignado;
  const listo = total !== undefined && !invalido && falta === 0 && (efectivo === 0 || (vuelto !== null && vuelto >= 0));
  const descuento = total === undefined ? 0 : subtotal - total;

  function cantidad(item: Item, valor: number) {
    cambiarItems(valor < 1 ? items.filter((otro) => otro !== item)
      : items.map((otro) => otro === item ? { ...item, cantidad: Math.min(valor, item.articulo.disponible) } : otro));
  }

  async function cobrar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enCurso.current || !listo) return;
    enCurso.current = true;
    ocupar(true);
    fallar("");
    const clave = `baratazo:cobro:${usuarioId}`;
    const lineas = items.map(({ articulo, cantidad: n }) => ({ varianteId: articulo.variante.id, cantidad: n }));
    const cuerpo = JSON.stringify({ dni, lineas });
    const pendiente = leerPendiente(sessionStorage.getItem(clave));
    const solicitudId = pendiente?.solicitudId ?? crypto.randomUUID();
    const cambiado = pendiente !== undefined && pendiente.cuerpo !== cuerpo;
    sessionStorage.setItem(clave, JSON.stringify({ solicitudId, cuerpo: pendiente?.cuerpo ?? cuerpo }));
    const elegidos = METODOS.filter((m) => (montos.get(m) ?? 0) > 0);
    const pagos = (total === 0 ? ["EFECTIVO" as const] : elegidos).map((metodo) => ({
      metodo, monto: montos.get(metodo) ?? 0, ...(metodo === "EFECTIVO" && { recibido: total === 0 ? 0 : entregado }),
    }));
    const terminar = (id: string, aviso: string) => {
      sessionStorage.removeItem(clave);
      cambiarItems([]); escribirDni(""); elegir("EFECTIVO"); recibir(""); repartir(new Map());
      alCobrar(id, aviso);
    };
    try {
      const venta = await api<Comprobante & { aviso?: string }>("/api/ventas", "POST", {
        dni, solicitudId, pagos, lineas,
      });
      terminar(venta.id, venta.aviso === "DNI_NO_RECONOCIDO"
        ? "Venta registrada. RENIEC no reconoce este DNI: verifícalo con el cliente." : "Venta registrada.");
    } catch (e) {
      const previa = e instanceof ErrorApi && e.estado === 409 ? e.ubicacion?.split("/").at(-1) : undefined;
      if (previa !== undefined && cambiado) {
        sessionStorage.removeItem(clave);
        fallar("La venta anterior sí se registró: revísala en Historial. El carrito actual aún no se ha cobrado.");
      } else if (previa !== undefined) {
        terminar(previa, "Este cobro ya estaba registrado. Revisa el comprobante antes de volver a cobrar.");
      } else {
        fallar(e instanceof ErrorApi ? e.message
          : "No hubo respuesta. Vuelve a pulsar Cobrar: si la venta ya se registró, no se cobrará dos veces.");
        recotizar((n) => n + 1);
      }
    } finally {
      enCurso.current = false;
      ocupar(false);
    }
  }

  return <section className="panel carrito" id="carrito" aria-labelledby="titulo-carrito">
    <h2 id="titulo-carrito">Carrito</h2>
    <form className="formulario" onSubmit={(e) => { void cobrar(e); }}><fieldset disabled={ocupado}>
      {items.length === 0 ? <p className="vacio">Agrega productos para empezar la venta.</p> : <ul className="carrito-lineas">
        {items.map((item) => {
          const nombre = `${item.articulo.variante.productoNombre} ${item.articulo.descripcion}`.trim();
          return <li key={item.articulo.variante.id}>
            <div><strong>{item.articulo.variante.productoNombre}</strong><small>{item.articulo.descripcion || item.articulo.variante.sku}</small></div>
            <span>{soles((cotizacion.datos?.lineas.find((linea) => linea.varianteId === item.articulo.variante.id)
              ?.precioUnitarioCentimos ?? item.articulo.variante.precioCentimos) * item.cantidad)}</span>
            <div className="cantidad" role="group" aria-label={`Cantidad de ${nombre}`}>
              <button type="button" className="boton" aria-label={`Quitar una unidad de ${nombre}`} onClick={() => { cantidad(item, item.cantidad - 1); }}>−</button>
              <output>{item.cantidad}</output>
              <button type="button" className="boton" aria-label={`Agregar una unidad de ${nombre}`} disabled={item.cantidad >= item.articulo.disponible}
                onClick={() => { cantidad(item, item.cantidad + 1); }}>+</button>
              <button type="button" className="boton" onClick={() => { cantidad(item, 0); }}>Quitar</button>
            </div>
          </li>;
        })}
      </ul>}
      <Campo nombre="DNI del cliente"><input name="dni" inputMode="numeric" autoComplete="off" pattern="[0-9]{8}" maxLength={8} required
        value={dni} onChange={(e) => { escribirDni(e.target.value.replace(/\D/gu, "")); }} /></Campo>
      <dl className="totales" aria-live="polite">
        <div><dt>Subtotal</dt><dd>{soles(subtotal)}</dd></div>
        {cotizacion.datos?.lineas.map((linea) => linea.descuento !== null && <div key={linea.varianteId} className="rebaja">
          <dt>Descuento en {linea.nombre}</dt><dd>−{soles(linea.descuento.descuentoCentimos)}</dd></div>)}
        {(cotizacion.datos?.descuentoVenta ?? null) !== null && <div className="rebaja"><dt>Descuento a la venta</dt><dd>−{soles(descuento)}</dd></div>}
        <div className="total"><dt>Total</dt><dd>{total === undefined ? "—" : soles(total)}</dd></div>
      </dl>
      {total === undefined && <p className="ayuda">{!cotizacion.pedida ? "Escribe el DNI para calcular el total con descuentos."
        : cotizacion.error ?? "Calculando el total…"}</p>}
      <fieldset className="formas"><legend>Forma de pago</legend>
        {[...METODOS, "MIXTO" as const].map((opcion) => <label key={opcion} className="opcion">
          <input type="radio" name="forma" checked={forma === opcion} onChange={() => { elegir(opcion); }} />
          {opcion === "MIXTO" ? "Mixto" : nombreMetodo(opcion)}</label>)}
      </fieldset>
      {forma === "MIXTO" && <>{METODOS.map((m) => <Campo key={m} nombre={`Monto en ${nombreMetodo(m).toLocaleLowerCase("es-PE")} (S/)`}>
        <input inputMode="decimal" value={partes.get(m) ?? ""} placeholder="0.00" maxLength={12}
          onChange={(e) => { repartir(new Map(partes).set(m, e.target.value)); }} /></Campo>)}
        <p className="ayuda" role="status">{invalido ? "Revisa los montos: usa soles con hasta dos decimales."
          : total === undefined ? "" : falta === 0 ? "Los pagos cubren el total."
            : falta > 0 ? `Falta asignar ${soles(falta)}.` : `Sobran ${soles(-falta)}.`}</p></>}
      {(forma === "EFECTIVO" || (forma === "MIXTO" && efectivo > 0)) && <>
        <Campo nombre="Efectivo recibido (S/)"><input inputMode="decimal" value={recibido} maxLength={12}
          placeholder={total === undefined ? "0.00" : (efectivo / 100).toFixed(2)} onChange={(e) => { recibir(e.target.value); }} /></Campo>
        {total !== undefined && <p className="vuelto" role="status">{vuelto === null ? "Monto recibido no válido."
          : vuelto < 0 ? `Faltan ${soles(-vuelto)} en efectivo.` : `Vuelto: ${soles(vuelto)}`}</p>}
      </>}
      {error !== "" && <p className="aviso error" role="alert">{error}</p>}
      <button type="submit" className="boton primario cobrar" disabled={!listo || ocupado}>
        {ocupado ? "Cobrando…" : total === undefined ? "Cobrar" : `Cobrar ${soles(total)}`}</button>
    </fieldset></form>
  </section>;
}

function Tienda({ usuarioId }: { usuarioId: string }) {
  const [revision, revisar] = useState(0);
  const claveCarrito = `baratazo:carrito:${usuarioId}`;
  const [lineas, cambiarLineas] = useState(() => leerLineas(sessionStorage.getItem(claveCarrito)));
  const [ocupado, ocupar] = useState(false);
  const [recibo, mostrar] = useState<{ id: string; aviso: string }>();
  const [mensaje, anunciar] = useState("");
  const variantes = useColeccion<VarianteCatalogo>("/api/variantes");
  const productos = useColeccion<Producto>("/api/productos");
  const stock = useColeccion<Stock>("/api/inventario", revision);
  const categorias = useColeccion<Categoria>("/api/categorias");
  const [categoria, elegirCategoria] = useState("");
  const porProducto = new Map(productos.datos?.map((p) => [p.id, p]));
  const porStock = new Map(stock.datos?.map((s) => [s.varianteId, s.stockActual]));
  const articulos: Articulo[] = (variantes.datos ?? []).map((variante) => ({
    variante, producto: porProducto.get(variante.productoId), disponible: porStock.get(variante.id) ?? 0,
    descripcion: Object.values(variante.atributos).join(" · "),
  }));
  const visibles = categoria === "" ? articulos : articulos.filter(({ producto }) => producto?.categoriaId === categoria);
  const filtro = useFiltro(visibles, ({ variante, producto, descripcion }) =>
    `${variante.productoNombre} ${producto?.marca ?? ""} ${variante.sku} ${variante.codigoBarras} ${descripcion}`);
  const carga = variantes.datos !== undefined && productos.datos !== undefined && (stock.datos !== undefined || articulos.length === 0);
  const items: Item[] = carga ? recuperarItems(lineas, articulos) : [];
  const unidades = items.reduce((suma, item) => suma + item.cantidad, 0);

  function cambiarItems(siguientes: Item[]) {
    const nuevas = siguientes.map(({ articulo, cantidad }) => ({ varianteId: articulo.variante.id, cantidad }));
    sessionStorage.setItem(claveCarrito, JSON.stringify(nuevas));
    cambiarLineas(nuevas);
  }

  function agregar(articulo: Articulo) {
    const actual = items.find((item) => item.articulo.variante.id === articulo.variante.id);
    if (actual !== undefined && actual.cantidad >= articulo.disponible) return;
    cambiarItems(actual === undefined ? [...items, { articulo, cantidad: 1 }]
      : items.map((item) => item === actual ? { articulo, cantidad: item.cantidad + 1 } : item));
    anunciar(`${articulo.variante.productoNombre} agregado al carrito.`);
  }

  return <>
    <p className="solo-lector" role="status">{mensaje}</p>
    {items.length > 0 && <a className="boton primario ir-carrito" href="#carrito">Ver carrito ({unidades})</a>}
    <div className="venta">
      <section className="panel" aria-label="Productos para vender">
        <div className="filtros"><Buscar valor={filtro.busqueda} cambiar={filtro.buscar} placeholder="Nombre, marca, SKU o barras" /></div>
        <div className="categorias" role="group" aria-label="Categoría">
          {[{ id: "", nombre: "Todo" }, ...categorias.datos ?? []].map(({ id, nombre }) => <button key={id} type="button"
            aria-pressed={categoria === id} onClick={() => { elegirCategoria(id); filtro.ir(1); }}>{nombre}</button>)}
        </div>
        {!carga ? <Cargando error={variantes.error ?? productos.error ?? stock.error} /> : <>
          {filtro.filas.length === 0 ? <p className="vacio">No hay productos que coincidan.</p> : <ul className="productos-grilla">
            {filtro.filas.map((articulo) => {
              const { variante, disponible, descripcion, producto } = articulo;
              const enCarrito = items.find((item) => item.articulo.variante.id === variante.id)?.cantidad ?? 0;
              return <li key={variante.id}>
                <button type="button" className="producto" disabled={ocupado || enCarrito >= disponible}
                  aria-label={`Agregar ${variante.productoNombre} ${descripcion}, ${soles(variante.precioCentimos)}`}
                  onClick={() => { agregar(articulo); }}>
                  <Imagen key={variante.imagen ?? producto?.imagen ?? ""} imagen={variante.imagen ?? producto?.imagen ?? null} />
                  {enCarrito > 0 && <span className="insignia">{enCarrito}</span>}
                  <span className="producto-nombre">{variante.productoNombre}</span>
                  <span className="producto-atributos">{descripcion || producto?.marca}</span>
                  <span className="producto-pie"><b>{soles(variante.precioCentimos)}</b>
                    <small className={disponible <= 3 ? "poco" : undefined}>{disponible === 0 ? "Sin stock" : `${String(disponible)} disp.`}</small></span>
                </button>
              </li>;
            })}
          </ul>}
          <Paginar pagina={filtro.pagina} hayMas={filtro.hayMas} cambiar={filtro.ir} />
        </>}
      </section>
      <Cobro usuarioId={usuarioId} items={items} cambiarItems={cambiarItems} ocupado={ocupado} ocupar={ocupar}
        alCobrar={(id, aviso) => { mostrar({ id, aviso }); revisar((n) => n + 1); }} />
    </div>
    {recibo !== undefined && <DialogoComprobante {...recibo} cerrar={() => { mostrar(undefined); }} />}
  </>;
}

export function Venta({ usuarioId, cajaAbierta, cargando, irCaja }: {
  usuarioId: string; cajaAbierta: boolean; cargando: boolean; irCaja: () => void;
}) {
  return <>
    <Titulo titulo="Venta" />
    {cargando ? <Cargando /> : cajaAbierta ? <Tienda usuarioId={usuarioId} /> : <section className="panel bloqueo">
      <h2>Venta bloqueada</h2><p>No tienes una sesión de caja abierta. Para vender, primero abre tu caja con su monto inicial.</p>
      <button type="button" className="boton primario" onClick={irCaja}>Ir a Caja</button>
    </section>}
  </>;
}
