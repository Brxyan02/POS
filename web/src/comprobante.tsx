import { createPortal } from "react-dom";
import { useDatos, type Comprobante, type Descuento } from "./api.ts";
import { fecha, nombreMetodo, soles } from "./formatos.ts";
import { Cargando, Dialogo } from "./ui.tsx";

const etiqueta = (descuento: Descuento) => descuento.tipo === "PORCENTAJE" ? ` (${String(descuento.valor)} %)` : "";

function Hoja({ venta }: { venta: Comprobante }) {
  const nombre = [venta.cliente.nombres, venta.cliente.apellidos].filter(Boolean).join(" ");
  return <article className="comprobante" aria-label={`Comprobante ${venta.numero}`}>
    <header><strong>baratazo.</strong><p>Comprobante interno {venta.numero}</p><p>{fecha(venta.ocurridaEn)}</p></header>
    {venta.anulacion !== null && <p className="anulada"><strong>VENTA ANULADA</strong><br />
      Anuló: {venta.anulacion.usuarioNombre ?? "—"} · {fecha(venta.anulacion.ocurridaEn)}<br />Motivo: {venta.anulacion.motivo}</p>}
    <dl>
      <div><dt>Vendió</dt><dd>{venta.vendedorNombre ?? "—"}</dd></div>
      <div><dt>DNI</dt><dd>{venta.cliente.dni}</dd></div>
      {nombre !== "" && <div><dt>Cliente</dt><dd>{nombre}</dd></div>}
    </dl>
    <ul>{venta.lineas.map((linea) => <li key={linea.varianteId}>
      <div><span>{linea.cantidad} × {linea.nombre}<small>{linea.sku} · {soles(linea.precioUnitarioCentimos)} c/u</small></span>
        <span>{soles(linea.importeCentimos)}</span></div>
      {linea.descuento !== null && <div className="rebaja"><span>Descuento aplicado{etiqueta(linea.descuento)}</span>
        <span>−{soles(linea.descuento.descuentoCentimos)}</span></div>}
    </li>)}</ul>
    <dl>
      {venta.descuentoVenta !== null && <div className="rebaja"><dt>Descuento a la venta{etiqueta(venta.descuentoVenta)}</dt>
        <dd>−{soles(venta.descuentoVenta.descuentoCentimos)}</dd></div>}
      <div><dt>Base imponible</dt><dd>{soles(venta.baseImponibleCentimos)}</dd></div>
      <div><dt>IGV 18 %</dt><dd>{soles(venta.igvCentimos)}</dd></div>
      <div className="total"><dt>Total</dt><dd>{soles(venta.totalCentimos)}</dd></div>
      {venta.pagos.map((pago, i) => <div key={i}><dt>{nombreMetodo(pago.metodo)}</dt><dd>{soles(pago.monto)}</dd></div>)}
      {venta.pagos.filter((pago) => pago.recibido !== null).map((pago, i) => <div key={i}>
        <dt>Recibido / vuelto</dt><dd>{soles(pago.recibido)} / {soles(pago.vuelto)}</dd></div>)}
    </dl>
    <p className="nota">{venta.nota}</p>
  </article>;
}

export function DialogoComprobante({ id, aviso = "", cerrar, revision = 0, children }: {
  id: string; aviso?: string; cerrar: () => void; revision?: number; children?: (venta: Comprobante) => React.ReactNode;
}) {
  const venta = useDatos<Comprobante>(`/api/ventas/${id}/comprobante`, revision);
  return <Dialogo titulo="Comprobante" cerrar={cerrar}>
    {aviso !== "" && <p className="aviso" role="status">{aviso}</p>}
    {venta.datos === undefined ? <Cargando error={venta.error} /> : <>
      {venta.datos.cliente.estado === "PENDIENTE" && <p className="aviso">El nombre del cliente está pendiente de RENIEC.</p>}
      <Hoja venta={venta.datos} />
      <div className="acciones"><button type="button" className="boton primario" onClick={() => { window.print(); }}>Imprimir</button>
        <button type="button" className="boton" onClick={cerrar}>Cerrar</button></div>
      {children?.(venta.datos)}
      {createPortal(<div className="impresion"><Hoja venta={venta.datos} /></div>, document.body)}
    </>}
  </Dialogo>;
}
