import { useState } from "react";
import { useDatos } from "./api.ts";
import { fecha, hoyLima, nombreMetodo, soles } from "./formatos.ts";
import { Campo, Cargando, Paginar, Tabla, Titulo, campo, useFiltro } from "./ui.tsx";

type Fila = Record<string, string | number | null>;
type Filtro = "dia" | "rango" | "dni" | "ninguno";
type Formato = "texto" | "soles" | "fecha" | "metodo";
interface Definicion { nombre: string; filtro: Filtro; columnas: [string, string, Formato?][] }

const VENTA: Definicion["columnas"] = [
  ["correlativo", "Número"], ["vendidaEn", "Fecha", "fecha"], ["totalCentimos", "Total", "soles"],
];
const ANULACIONES: Definicion["columnas"] = [...VENTA, ["anuladaEn", "Anulada", "fecha"], ["motivo", "Motivo"]];
const REPORTES = new Map<string, Definicion>([
  ["resumen-dia", { nombre: "Resumen del día", filtro: "dia", columnas: [["metodo", "Método", "metodo"], ["totalCentimos", "Total", "soles"]] }],
  ["ventas-por-dia", { nombre: "Ventas por fecha", filtro: "rango", columnas: [["fecha", "Fecha"], ["ventas", "Ventas"], ["totalCentimos", "Total", "soles"]] }],
  ["ventas-por-cajero", { nombre: "Ventas por cajero", filtro: "rango", columnas: [["vendedorNombre", "Cajero"], ["ventas", "Ventas"], ["totalCentimos", "Total", "soles"]] }],
  ["ventas-por-producto", { nombre: "Ventas por producto", filtro: "rango", columnas: [["nombre", "Producto"], ["unidades", "Unidades"], ["totalCentimos", "Total", "soles"]] }],
  ["ventas-por-variante", { nombre: "Ventas por variante", filtro: "rango", columnas: [["nombre", "Producto"], ["sku", "SKU"], ["unidades", "Unidades"], ["totalCentimos", "Total", "soles"]] }],
  ["ventas-por-metodo-pago", { nombre: "Ventas por método de pago", filtro: "rango", columnas: [["metodo", "Método", "metodo"], ["totalCentimos", "Total", "soles"]] }],
  ["cuadre-caja", { nombre: "Cuadre de caja", filtro: "rango", columnas: [["usuarioNombre", "Cajero"], ["cerradaEn", "Cierre", "fecha"], ["efectivoEsperado", "Esperado", "soles"], ["efectivoContado", "Contado", "soles"], ["diferencia", "Diferencia", "soles"]] }],
  ["stock-bajo", { nombre: "Stock bajo", filtro: "ninguno", columnas: [["nombre", "Producto"], ["sku", "SKU"], ["stockActual", "Disponible"], ["stockMinimo", "Mínimo"]] }],
  ["historial-cliente", { nombre: "Compras de un cliente", filtro: "dni", columnas: VENTA }],
]);

function ver(valor: string | number | null | undefined, formato: Formato = "texto") {
  if (valor === null || valor === undefined) return "—";
  if (formato === "soles") return soles(Number(valor));
  if (formato === "fecha") return fecha(String(valor));
  return formato === "metodo" ? nombreMetodo(String(valor)) : valor;
}

function Filas({ titulo, filas, columnas }: { titulo: string; filas: Fila[]; columnas: Definicion["columnas"] }) {
  const pagina = useFiltro(filas, () => "");
  const conIndice = pagina.filas.map((fila, indice) => ({ fila, indice }));
  return <>
    <h2>{titulo}</h2>
    <Tabla etiqueta={titulo} filas={conIndice} id={(f) => String(f.indice)} vacio="Sin datos para este periodo."
      columnas={columnas.map(([clave, nombre, formato]) => ({ nombre, ver: (f: { fila: Fila }) => ver(new Map(Object.entries(f.fila)).get(clave), formato) }))} />
    {filas.length > 20 && <Paginar pagina={pagina.pagina} hayMas={pagina.hayMas} cambiar={pagina.ir} />}
  </>;
}

interface Respuesta { datos?: Fila[]; pagos?: Fila[]; anulaciones?: Fila[]; ventas?: number; totalCentimos?: number; ticketPromedioCentimos?: number }

function Resultado({ ruta, reporte, definicion }: { ruta: string; reporte: string; definicion: Definicion }) {
  const respuesta = useDatos<Respuesta>(ruta);
  const datos = respuesta.datos;
  if (datos === undefined) return <section className="panel"><Cargando error={respuesta.error} /></section>;
  return <section className="panel" aria-label={definicion.nombre}>
    <a className="boton descargar" download={`${reporte}.csv`} href={`${ruta}${ruta.includes("?") ? "&" : "?"}formato=csv`}>Descargar CSV</a>
    {reporte === "resumen-dia" && <dl className="cifras">
      <div><dt>Ventas</dt><dd>{datos.ventas}</dd></div>
      <div><dt>Total</dt><dd>{soles(datos.totalCentimos ?? 0)}</dd></div>
      <div><dt>Ticket promedio</dt><dd>{soles(datos.ticketPromedioCentimos ?? 0)}</dd></div>
    </dl>}
    <Filas titulo={definicion.nombre} filas={datos.datos ?? datos.pagos ?? []} columnas={definicion.columnas} />
    {datos.anulaciones !== undefined && <Filas titulo="Anulaciones" filas={datos.anulaciones} columnas={ANULACIONES} />}
  </section>;
}

export function Reportes() {
  const [reporte, elegir] = useState("resumen-dia");
  const [consulta, consultar] = useState<{ ruta: string; reporte: string; vez: number }>({ ruta: "/api/reportes/resumen-dia", reporte: "resumen-dia", vez: 0 });
  const filtro = REPORTES.get(reporte)?.filtro;
  const mostrado = REPORTES.get(consulta.reporte);
  return <>
    <Titulo codigo="Administración / Reportes" titulo="Reportes" detalle="Consulta las ventas y la caja, y descárgalas en CSV. Las anuladas van aparte." />
    <form className="panel filtros" onSubmit={(e) => {
      e.preventDefault();
      const datos = new FormData(e.currentTarget);
      const parametros = new URLSearchParams();
      for (const clave of ["fecha", "desde", "hasta", "dni"]) {
        const valor = campo(datos, clave);
        if (valor !== "") parametros.set(clave, valor);
      }
      const cadena = parametros.toString();
      consultar({ reporte, ruta: `/api/reportes/${reporte}${cadena === "" ? "" : `?${cadena}`}`, vez: consulta.vez + 1 });
    }}>
      <Campo nombre="Reporte"><select value={reporte} onChange={(e) => { elegir(e.target.value); }}>
        {[...REPORTES].map(([clave, { nombre }]) => <option key={clave} value={clave}>{nombre}</option>)}
      </select></Campo>
      {filtro === "dia" && <Campo nombre="Fecha"><input type="date" name="fecha" defaultValue={hoyLima()} required /></Campo>}
      {filtro === "dni" && <Campo nombre="DNI"><input name="dni" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} required /></Campo>}
      {filtro === "rango" && <>
        <Campo nombre="Desde"><input type="date" name="desde" defaultValue={hoyLima(6)} required /></Campo>
        <Campo nombre="Hasta"><input type="date" name="hasta" defaultValue={hoyLima()} required /></Campo>
      </>}
      <button type="submit" className="boton primario">Ver reporte</button>
    </form>
    {mostrado !== undefined && <Resultado key={consulta.vez} ruta={consulta.ruta} reporte={consulta.reporte} definicion={mostrado} />}
  </>;
}
