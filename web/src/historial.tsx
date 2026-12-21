import { useState } from "react";
import { api, useDatos, type Comprobante, type Pagina, type ResumenVenta } from "./api.ts";
import { DialogoComprobante } from "./comprobante.tsx";
import { fecha, soles } from "./formatos.ts";
import { Buscar, Campo, Cargando, Estado, Formulario, Paginar, Tabla, Titulo, campo } from "./ui.tsx";

function Anular({ venta, puede, hecho }: { venta: Comprobante; puede: boolean; hecho: () => void }) {
  if (venta.estado !== "COMPLETADA") return null;
  return <section className="anular" aria-labelledby="anular"><h3 id="anular">Anular venta</h3>
    {!puede ? <p className="aviso">Para anular necesitas tu propia caja abierta. Ábrela en Caja.</p> : <>
      <p>Se devolverá el stock y, si hubo efectivo, saldrá de tu caja. No se puede deshacer.</p>
      <Formulario texto="Anular venta" guardar={async (datos) => {
        await api(`/api/ventas/${venta.id}/anulacion`, "POST", { motivo: campo(datos, "motivo") });
        hecho();
      }}><Campo nombre="Motivo de la anulación"><textarea name="motivo" maxLength={240} required /></Campo></Formulario>
    </>}
  </section>;
}

export function HistorialVentas({ dni, puedeAnular }: { dni?: string | undefined; puedeAnular: boolean }) {
  const [pagina, ir] = useState(1);
  const [revision, revisar] = useState(0);
  const [busqueda, buscar] = useState("");
  const [abierta, abrir] = useState<string>();
  const filtro = dni === undefined ? "" : `&dni=${dni}`;
  const ventas = useDatos<Pagina<ResumenVenta>>(`/api/ventas?pagina=${String(pagina)}${filtro}`, revision);
  const numero = (venta: ResumenVenta) => `${venta.serie}-${String(venta.correlativo)}`;
  const consulta = busqueda.trim().toLocaleLowerCase("es-PE");
  const filas = ventas.datos?.datos.filter((v) =>
    `${numero(v)} ${v.vendedorNombre ?? ""} ${v.anuladorNombre ?? ""}`.toLocaleLowerCase("es-PE").includes(consulta)) ?? [];
  return <section className="panel" aria-label="Ventas">
    <div className="filtros"><Buscar valor={busqueda} cambiar={buscar} placeholder="Número o persona, en esta página" /></div>
    {ventas.datos === undefined ? <Cargando error={ventas.error} /> : <>
      <Tabla etiqueta="Ventas" filas={filas} id={(v) => v.id} vacio="No hay ventas para mostrar." columnas={[
        { nombre: "Número", ver: numero, orden: (v) => v.correlativo },
        { nombre: "Fecha", ver: (v) => fecha(v.ocurridaEn), orden: (v) => v.ocurridaEn },
        { nombre: "Vendió", ver: (v) => v.vendedorNombre ?? "—" },
        { nombre: "Total", ver: (v) => soles(v.totalCentimos), orden: (v) => v.totalCentimos },
        { nombre: "Estado", ver: (v) => <><Estado activo={v.estado === "COMPLETADA"} si="Completada" no="Anulada" />
          {v.anuladorNombre !== null && <small>Anuló: {v.anuladorNombre}</small>}</> },
        { nombre: "Acción", ver: (v) => <button type="button" className="boton" aria-label={`Ver venta ${numero(v)}`}
          onClick={() => { abrir(v.id); }}>Ver venta</button> },
      ]} />
      <Paginar pagina={pagina} hayMas={ventas.datos.hayMas} cambiar={ir} />
    </>}
    {abierta !== undefined && <DialogoComprobante id={abierta} revision={revision} cerrar={() => { abrir(undefined); }}>
      {(venta) => <Anular venta={venta} puede={puedeAnular} hecho={() => { revisar((n) => n + 1); }} />}
    </DialogoComprobante>}
  </section>;
}

export function Historial({ admin, puedeAnular }: { admin: boolean; puedeAnular: boolean }) {
  return <>
    <Titulo codigo="Operación / 03" titulo="Historial" detalle={admin ? "Todas las ventas, con su comprobante." : "Tus ventas, con su comprobante."} />
    <HistorialVentas puedeAnular={puedeAnular} />
  </>;
}
