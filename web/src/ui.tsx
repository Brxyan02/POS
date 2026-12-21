import { useId, useLayoutEffect, useRef, useState, type SubmitEvent, type ReactNode } from "react";
import { mensajeError } from "./api.ts";

export type Icono = "caja" | "venta" | "historial" | "catalogo" | "stock" | "descuentos" | "usuarios" | "reportes" | "salir" | "chip" | "mas" |
  "panel" | "clientes" | "auditoria" | "perfil" | "sol" | "luna";
const trazos = new Map<Icono, string>(Object.entries({
  caja: "M3 5h18v14H3z M3 10h18 M9 15h6",
  venta: "M3 4h2l2 11h12l2-8H6 M9 20h.01 M18 20h.01",
  historial: "M4 10a8 8 0 1 1 1 7 M4 5v5h5 M12 8v5l3 2",
  catalogo: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  stock: "m3 7 9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10",
  descuentos: "M3 4h9l9 9-8 8-10-10z M7 8h.01",
  usuarios: "M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M15 4a4 4 0 0 1 0 8 M21 20v-2a4 4 0 0 0-3-4 M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
  reportes: "M3 3v18h18 M8 16v-4 M13 16V7 M18 16V4",
  salir: "M11 3H4v18h7 M9 12h12 M17 8l4 4-4 4",
  chip: "M5 5h14v14H5z M9 9h6v6H9z M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M2 15h3 M19 9h3 M19 15h3",
  mas: "M12 5v14 M5 12h14",
  panel: "M3 3h8v10H3z M13 3h8v6h-8z M13 11h8v10h-8z M3 15h8v6H3z",
  clientes: "M3 5h18v14H3z M11 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M6 16c1-3 5-3 6 0 M15 10h3 M15 14h3",
  auditoria: "M5 3h10l4 4v14H5z M15 3v5h4 M8 12l2 2 4-4 M8 17h8",
  sol: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M4 12H2 M22 12h-2 M5 5l1.5 1.5 M17.5 17.5 19 19 M5 19l1.5-1.5 M17.5 6.5 19 5",
  luna: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  perfil: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M5 21a7 7 0 0 1 14 0",
} satisfies Record<Icono, string>).map(([nombre, trazo]) => [nombre as Icono, trazo]));

export function Icon({ nombre }: { nombre: Icono }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={trazos.get(nombre)} /></svg>;
}

export function Marca() {
  return <div className="marca">
    <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
      <rect className="logo-fondo" width="32" height="32" rx="9" />
      <path className="logo-etiqueta" d="M6 8a2 2 0 0 1 2-2h8.2a2 2 0 0 1 1.4.6l8 8a2 2 0 0 1 0 2.8l-8.2 8.2a2 2 0 0 1-2.8 0l-8-8a2 2 0 0 1-.6-1.4z" />
      <path className="logo-rayo" d="m17.6 9.5-6.1 8h3.7l-1.7 6 6.8-8.6h-3.9z" />
    </svg>
    baratazo
  </div>;
}

export function Titulo({ titulo, acciones }: { titulo: string; acciones?: ReactNode }) {
  return <header className="titulo"><h1>{titulo}</h1>{acciones}</header>;
}

export function Estado({ activo, si = "Activo", no = "Inactivo" }: { activo: boolean; si?: string; no?: string }) {
  return <span className={`estado ${activo ? "estado-si" : ""}`}><span aria-hidden="true" />{activo ? si : no}</span>;
}

export function Cargando({ error }: { error?: string | undefined }) {
  return error === undefined ? <p className="aviso" role="status">Cargando…</p>
    : <p className="aviso error" role="alert">{error}</p>;
}

export function Campo({ nombre, children }: { nombre: string; children: ReactNode }) {
  return <label className="campo"><span>{nombre}</span>{children}</label>;
}

export function Monto({ nombre, predeterminado }: { nombre: string; predeterminado?: string }) {
  return <Campo nombre={nombre}><input name="monto" inputMode="decimal" pattern="[0-9]+([,.][0-9]{1,2})?"
    placeholder="0.00" defaultValue={predeterminado} maxLength={18} required /></Campo>;
}

export function literal(datos: FormData, clave: string): string {
  const valor = datos.get(clave);
  return typeof valor === "string" ? valor : "";
}

export function campo(datos: FormData, clave: string): string {
  const valor = datos.get(clave);
  return typeof valor === "string" ? valor.trim() : "";
}

export function entero(datos: FormData, clave: string): number {
  const texto = campo(datos, clave);
  const valor = Number(texto);
  if (!/^-?\d+$/u.test(texto) || !Number.isSafeInteger(valor)) throw new Error("Ingresa un número entero válido.");
  return valor;
}

export function Formulario({ children, texto, guardar, cancelar, clase = "" }: {
  children: ReactNode; texto: string; guardar: (datos: FormData) => Promise<void>; cancelar?: (() => void) | undefined; clase?: string;
}) {
  const [guardando, cambiar] = useState(false);
  const [error, fallar] = useState("");
  async function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando) return;
    cambiar(true);
    fallar("");
    try {
      await guardar(new FormData(evento.currentTarget));
    } catch (e) {
      fallar(mensajeError(e));
    } finally {
      cambiar(false);
    }
  }
  return <form className={`formulario ${clase}`} onSubmit={(evento) => { void enviar(evento); }}>
    <fieldset disabled={guardando}>{children}</fieldset>
    {error !== "" && <p className="aviso error" role="alert">{error}</p>}
    <div className="acciones">
      <button className="boton primario" disabled={guardando} type="submit">{guardando ? "Guardando…" : texto}</button>
      {cancelar !== undefined && <button className="boton" disabled={guardando} type="button" onClick={cancelar}>Cancelar</button>}
    </div>
  </form>;
}

export function Dialogo({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const previo = document.activeElement;
    const dialogo = ref.current;
    dialogo?.showModal();
    return () => {
      dialogo?.close();
      if (previo instanceof HTMLElement && previo.isConnected) previo.focus();
    };
  }, []);
  return <dialog ref={ref} aria-labelledby={id} onCancel={(evento) => { evento.preventDefault(); cerrar(); }}>
    <div className="dialogo-cabeza"><h2 id={id}>{titulo}</h2><button type="button" className="boton cerrar" aria-label="Cerrar ventana" onClick={cerrar}>×</button></div>
    {children}
  </dialog>;
}

export interface Columna<T> { nombre: string; ver: (fila: T) => ReactNode; orden?: (fila: T) => string | number }

export function Tabla<T>({ filas, columnas, id, vacio = "No hay resultados.", etiqueta }: {
  filas: T[]; columnas: Columna<T>[]; id: (fila: T) => string; vacio?: string; etiqueta: string;
}) {
  const [orden, cambiar] = useState<{ nombre: string; asc: boolean }>();
  const criterio = columnas.find(({ nombre }) => nombre === orden?.nombre)?.orden;
  const visibles = criterio === undefined || orden === undefined ? filas : [...filas].sort((a, b) => {
    const primero = criterio(a);
    const segundo = criterio(b);
    const diferencia = typeof primero === "number" && typeof segundo === "number"
      ? primero - segundo : String(primero).localeCompare(String(segundo), "es-PE");
    return orden.asc ? diferencia : -diferencia;
  });
  if (visibles.length === 0) return <p className="vacio">{vacio}</p>;
  return <table aria-label={etiqueta} role="table"><thead role="rowgroup"><tr role="row">{columnas.map(({ nombre, orden: ordenar }) =>
    <th role="columnheader" scope="col" key={nombre} aria-sort={orden?.nombre === nombre ? orden.asc ? "ascending" : "descending" : undefined}>
      {ordenar === undefined ? nombre : <button className="orden" type="button" onClick={() => { cambiar({ nombre, asc: orden?.nombre !== nombre || !orden.asc }); }}>{nombre} <span aria-hidden="true">{orden?.nombre === nombre ? orden.asc ? "↑" : "↓" : "↕"}</span></button>}
    </th>)}</tr></thead>
    <tbody role="rowgroup">{visibles.map((fila) => <tr key={id(fila)} role="row">{columnas.map(({ nombre, ver }) =>
      <td role="cell" key={nombre}><span className="celda-etiqueta" aria-hidden="true">{nombre}</span><div>{ver(fila)}</div></td>
    )}</tr>)}</tbody></table>;
}

export function Paginar({ pagina, hayMas, cambiar }: { pagina: number; hayMas: boolean; cambiar: (pagina: number) => void }) {
  return <nav className="paginar" aria-label="Paginación"><button type="button" className="boton" disabled={pagina === 1}
    onClick={() => { cambiar(pagina - 1); }}>Anterior</button><span aria-live="polite">Página {pagina}</span>
    <button type="button" className="boton" disabled={!hayMas} onClick={() => { cambiar(pagina + 1); }}>Siguiente</button></nav>;
}

export function Buscar({ valor, cambiar, placeholder }: { valor: string; cambiar: (valor: string) => void; placeholder: string }) {
  return <Campo nombre="Buscar"><input type="search" maxLength={120} value={valor} onChange={(e) => { cambiar(e.target.value); }} placeholder={placeholder} /></Campo>;
}

export function useFiltro<T>(filas: T[], texto: (fila: T) => string) {
  const [busqueda, fijarBusqueda] = useState("");
  const [solicitada, ir] = useState(1);
  const consulta = busqueda.trim().toLocaleLowerCase("es-PE");
  const filtradas = filas.filter((fila) => texto(fila).toLocaleLowerCase("es-PE").includes(consulta));
  const pagina = Math.min(solicitada, Math.max(1, Math.ceil(filtradas.length / 20)));
  return {
    busqueda, buscar: (valor: string) => { fijarBusqueda(valor); ir(1); }, pagina, ir,
    filas: filtradas.slice((pagina - 1) * 20, pagina * 20), hayMas: filtradas.length > pagina * 20,
  };
}
