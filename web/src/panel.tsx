import { useDatos } from "./api.ts";
import { soles } from "./formatos.ts";
import { Cargando, Titulo } from "./ui.tsx";

interface Indicadores {
  fecha: string; ventasHoy: number; totalHoyCentimos: number; ticketPromedioHoyCentimos: number; anulacionesHoy: number;
  variantesStockBajo: number; ventasPorDia: { fecha: string; ventas: number; totalCentimos: number }[];
}

const diaCorto = (fecha: string) => `${fecha.slice(8)}/${fecha.slice(5, 7)}`;

export function Panel() {
  const panel = useDatos<Indicadores>("/api/reportes/panel");
  const datos = panel.datos;
  const maximo = Math.max(1, ...(datos?.ventasPorDia.map((dia) => dia.totalCentimos) ?? []));
  return <>
    <Titulo codigo="Administración / Panel" titulo="Panel" detalle="Cifras clave de hoy y de los últimos siete días." />
    {datos === undefined ? <Cargando error={panel.error} /> : <>
      <dl className="cifras">
        <div><dt>Vendido hoy</dt><dd>{soles(datos.totalHoyCentimos)}</dd></div>
        <div><dt>Ventas hoy</dt><dd>{datos.ventasHoy}</dd></div>
        <div><dt>Ticket promedio</dt><dd>{soles(datos.ticketPromedioHoyCentimos)}</dd></div>
        <div><dt>Anulaciones hoy</dt><dd>{datos.anulacionesHoy}</dd></div>
        <div><dt>Variantes con stock bajo</dt><dd>{datos.variantesStockBajo}</dd></div>
      </dl>
      <section className="panel" aria-labelledby="grafico"><h2 id="grafico">Ventas de los últimos 7 días</h2>
        <ul className="barras">{datos.ventasPorDia.map((dia) => <li key={dia.fecha}>
          <span>{diaCorto(dia.fecha)}</span>
          <progress max={maximo} value={dia.totalCentimos} aria-label={`Vendido el ${diaCorto(dia.fecha)}`} />
          <strong>{soles(dia.totalCentimos)}</strong>
        </li>)}</ul>
      </section>
    </>}
  </>;
}
