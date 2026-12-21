import { soles } from "./formatos.ts";

export interface Punto { etiqueta: string; valor: number }

export function GraficoLineas({ puntos }: { puntos: Punto[] }) {
  const maximo = Math.max(0, ...puntos.map(({ valor }) => valor)) || 10_000;
  const x = (i: number) => (i + .5) * 100 / Math.max(1, puntos.length);
  const y = (valor: number) => 100 - valor * 100 / maximo;
  const linea = puntos.map(({ valor }, i) => `${i === 0 ? "M" : "L"}${String(x(i))} ${String(y(valor))}`).join(" ");
  return <figure className="grafico">
    <div className="grafico-escala" aria-hidden="true"><span>{soles(maximo)}</span><span>{soles(Math.round(maximo / 2))}</span><span>{soles(0)}</span></div>
    <div className="grafico-lienzo" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {puntos.length > 0 && <path className="grafico-area" d={`${linea} L${String(x(puntos.length - 1))} 100 L${String(x(0))} 100 Z`} />}
        <path className="grafico-linea" d={linea} />
      </svg>
      {puntos.map(({ etiqueta, valor }, i) => <span key={etiqueta} className="grafico-punto" title={`${etiqueta}: ${soles(valor)}`}
        style={{ left: `${String(x(i))}%`, top: `${String(y(valor))}%` }} />)}
    </div>
    <div className="grafico-dias" aria-hidden="true">{puntos.map(({ etiqueta }) => <span key={etiqueta}>{etiqueta}</span>)}</div>
    <figcaption className="solo-lector"><ul>{puntos.map(({ etiqueta, valor }) => <li key={etiqueta}>{etiqueta}: {soles(valor)}</li>)}</ul></figcaption>
  </figure>;
}
