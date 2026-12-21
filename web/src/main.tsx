import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, ErrorApi, mensajeError, observarSesionExpirada, useDatos, type Caja, type Modo, type Sesion } from "./api.ts";
import { Cajas, rutaCajas } from "./caja.tsx";
import { Catalogo } from "./catalogo.tsx";
import { Stock } from "./stock.tsx";
import { Descuentos } from "./descuentos.tsx";
import { Usuarios } from "./usuarios.tsx";
import { Venta } from "./venta.tsx";
import { Historial } from "./historial.tsx";
import { Panel } from "./panel.tsx";
import { Clientes } from "./clientes.tsx";
import { Reportes } from "./reportes.tsx";
import { Auditoria } from "./auditoria.tsx";
import { Perfil } from "./perfil.tsx";
import { Cargando, Icon, Marca, type Icono } from "./ui.tsx";
import "./estilos.css";

interface Seccion { id: Icono; nombre: string }
const OPERACION: Seccion[] = [
  { id: "caja", nombre: "Caja" }, { id: "venta", nombre: "Venta" }, { id: "historial", nombre: "Historial" }, { id: "perfil", nombre: "Perfil" },
];
const ADMINISTRACION: Seccion[] = [
  { id: "caja", nombre: "Caja" }, { id: "panel", nombre: "Panel" }, { id: "catalogo", nombre: "Catálogo" }, { id: "stock", nombre: "Stock" },
  { id: "clientes", nombre: "Clientes" }, { id: "descuentos", nombre: "Descuentos" }, { id: "reportes", nombre: "Reportes" },
  { id: "usuarios", nombre: "Usuarios" }, { id: "auditoria", nombre: "Auditoría" }, { id: "perfil", nombre: "Perfil" },
];

function Ingreso({ aviso }: { aviso: string }) {
  const errorIngreso = new URLSearchParams(window.location.search).get("ingreso") === "no-disponible"
    ? "No se pudo iniciar sesión. Verifica que tu cuenta esté autorizada e inténtalo de nuevo." : "";
  const detalle = aviso || errorIngreso;
  return <main className="ingreso">
    <section className="ingreso-portada" aria-label="Baratazo">
      <Marca />
      <div className="ingreso-mensaje"><p className="ceja">Punto de venta / 01</p><p className="eslogan">La tienda,<br />en orden<span>.</span></p></div>
      <svg className="circuito" viewBox="0 0 460 240" fill="none" aria-hidden="true">
        <path d="M12 183h112l53-53h56m-190 79h106l42-42h42m0-72h-58l-51-51H69m164 16h-38l-40-40H36m344 40h18l33-33h17m-68 68h50l18-18m-68 53h48l20 20m-68 17h22l46 46" />
        <path d="M233 36h147v147H233z M251 54h111v111H251z M275 78h63v63h-63z" />
        <circle cx="12" cy="183" r="5" /><circle cx="43" cy="209" r="5" /><circle cx="69" cy="44" r="5" />
        <circle cx="36" cy="20" r="5" /><circle cx="448" cy="27" r="5" /><circle cx="448" cy="77" r="5" />
        <circle cx="448" cy="150" r="5" /><circle cx="448" cy="213" r="5" />
      </svg>
      <p className="ingreso-pie ceja"><span>Electrónica</span><span>Lima, Perú</span></p>
    </section>
    <section className="ingreso-acceso">
      <div><p className="ceja">Acceso al personal</p><h1>Inicia sesión</h1>
        <p>Usa una cuenta de Google autorizada para tu tienda.</p>
        {detalle !== "" && <p role="alert" className="aviso error">{detalle}</p>}
        <a className="boton primario ingreso-boton" href="/auth/google"><strong aria-hidden="true">G</strong> Continuar con Google <span aria-hidden="true">↗</span></a>
      </div>
    </section>
  </main>;
}

function Vista({ seccion, sesion, lista, actualizar, navegar, ocupado, cerrarSesion }: {
  seccion: Seccion; sesion: Sesion; lista: ReturnType<typeof useDatos<Caja[]>>; actualizar: () => void;
  navegar: (destino: Icono) => void; ocupado: boolean; cerrarSesion: () => void;
}) {
  const cajaAbierta = lista.datos?.some((caja) => caja.estado === "ABIERTA" && caja.usuarioId === sesion.usuario.id) === true;
  switch (seccion.id) {
    case "venta": return <Venta usuarioId={sesion.usuario.id} cajaAbierta={cajaAbierta} cargando={lista.datos === undefined}
      irCaja={() => { navegar("caja"); }} />;
    case "historial": return <Historial admin={sesion.usuario.rol === "ADMIN"} puedeAnular={cajaAbierta} />;
    case "panel": return <Panel />;
    case "clientes": return <Clientes puedeAnular={cajaAbierta} />;
    case "reportes": return <Reportes />;
    case "auditoria": return <Auditoria />;
    case "perfil": return <Perfil sesion={sesion} ocupado={ocupado} cerrarSesion={cerrarSesion} />;
    case "catalogo": return <Catalogo />;
    case "stock": return <Stock />;
    case "descuentos": return <Descuentos />;
    case "usuarios": return <Usuarios actualizarSesion={actualizar} />;
    default: return <Cajas sesion={sesion} lista={lista} actualizar={actualizar} />;
  }
}

function Espacio({ sesion, actualizarSesion, salir }: { sesion: Sesion; actualizarSesion: (sesion: Sesion) => void; salir: () => void }) {
  const [vista, cambiarVista] = useState<Icono>("caja");
  const [revision, recargar] = useState(0);
  const [ocupado, ocupar] = useState(false);
  const [error, fallar] = useState("");
  const [mensaje, anunciar] = useState("");
  const principal = useRef<HTMLElement>(null);
  const lista = useDatos<Caja[]>(rutaCajas, revision);
  const administra = sesion.usuario.rol === "ADMIN" && sesion.modo === "ADMIN";
  const secciones = administra ? ADMINISTRACION : OPERACION;
  const seccion = secciones.find(({ id }) => id === vista) ?? secciones[0];
  if (seccion === undefined) throw new Error("No hay una sección inicial.");
  const cajaAbierta = lista.datos?.some((caja) => caja.usuarioId === sesion.usuario.id && caja.estado === "ABIERTA") === true;

  function navegar(destino: Icono) {
    cambiarVista(destino);
    if (destino === "caja") recargar((n) => n + 1);
    principal.current?.focus();
    window.scrollTo(0, 0);
  }

  async function ejecutar(accion: () => Promise<void>) {
    ocupar(true);
    fallar("");
    try { await accion(); } catch (e) { fallar(mensajeError(e)); } finally { ocupar(false); }
  }

  function modo(destino: Modo) {
    if (destino === sesion.modo) return;
    void ejecutar(async () => {
      actualizarSesion(await api<Sesion>("/api/sesion/modo", "PUT", { modo: destino }));
      anunciar(destino === "ADMIN" ? "Modo admin activado." : "Modo caja activado.");
      navegar("caja");
    });
  }

  const cerrarSesion = () => { void ejecutar(async () => { await api("/api/sesion", "DELETE"); salir(); }); };

  return <div className="app">
    <a className="saltar" href="#contenido">Saltar al contenido</a>
    <aside className="riel">
      <Marca />
      <nav className="navegacion" aria-label="Navegación principal">
        <p className="ceja">{administra ? "Administración" : "Operación"}</p>
        {secciones.map(({ id, nombre }) => <button key={id} type="button" aria-current={seccion.id === id ? "page" : undefined}
          aria-disabled={id === "venta" && !cajaAbierta ? true : undefined}
          aria-describedby={id === "venta" && !cajaAbierta ? "venta-bloqueada" : undefined}
          onClick={() => { if (id !== "venta" || cajaAbierta) navegar(id); }}>
          <Icon nombre={id} /><span>{nombre}</span>
        </button>)}
        {!administra && !cajaAbierta && <p id="venta-bloqueada" className="nota-riel">Abre tu caja para habilitar Venta.</p>}
      </nav>
      <div className="riel-pie ceja"><span aria-hidden="true" /> Sucursal única · PE</div>
    </aside>
    <div className="espacio">
      <header className="barra">
        <div className="cuenta"><span className="avatar" aria-hidden="true">{sesion.usuario.nombre.slice(0, 1).toLocaleUpperCase("es-PE")}</span>
          <div><strong>{sesion.usuario.nombre}</strong><small>{sesion.usuario.rol === "ADMIN" ? "Administrador" : "Cajero"}</small></div>
        </div>
        <div className="barra-acciones">
          {sesion.usuario.rol === "ADMIN" && <div className="modos" role="group" aria-label="Modo de trabajo">
            <button type="button" disabled={ocupado} aria-pressed={sesion.modo === "CAJA"} onClick={() => { modo("CAJA"); }}>Modo caja</button>
            <button type="button" disabled={ocupado} aria-pressed={sesion.modo === "ADMIN"} onClick={() => { modo("ADMIN"); }}>Modo admin</button>
          </div>}
          <button className="boton salir" type="button" disabled={ocupado} onClick={cerrarSesion}><Icon nombre="salir" /> Salir</button>
        </div>
      </header>
      <main className="contenido" id="contenido" tabIndex={-1} ref={principal}>
        <p className="solo-lector" role="status">{mensaje}</p>
        {error !== "" && <p role="alert" className="aviso error">{error}</p>}
        <Vista key={seccion.id} seccion={seccion} sesion={sesion} lista={lista} navegar={navegar} ocupado={ocupado}
          cerrarSesion={cerrarSesion} actualizar={() => {
          recargar((n) => n + 1);
          if (seccion.id === "usuarios") {
            void api<Sesion>("/api/sesion").then(actualizarSesion, (e: unknown) => {
              if (e instanceof ErrorApi && e.estado === 401) salir(); else fallar(mensajeError(e));
            });
          }
        }} />
      </main>
    </div>
  </div>;
}

function App() {
  const [sesion, cambiar] = useState<Sesion | null>();
  const [aviso, avisar] = useState("");
  const [error, fallar] = useState("");
  const [intento, reintentar] = useState(0);
  useEffect(() => observarSesionExpirada(() => { avisar("Tu sesión venció. Vuelve a ingresar."); cambiar(null); }), []);
  useEffect(() => {
    const control = new AbortController();
    void api<Sesion>("/api/sesion", "GET", undefined, control.signal).then(
      (datos) => { if (!control.signal.aborted) cambiar(datos); },
      (e: unknown) => {
        if (control.signal.aborted) return;
        if (e instanceof ErrorApi && e.estado === 401) cambiar(null); else fallar(mensajeError(e));
      },
    );
    return () => { control.abort(); };
  }, [intento]);
  if (sesion === undefined) return <main className="arranque">
    <Marca /><Cargando error={error || undefined} />
    {error !== "" && <button className="boton" type="button" onClick={() => { fallar(""); reintentar((n) => n + 1); }}>Reintentar</button>}
  </main>;
  return sesion === null ? <Ingreso aviso={aviso} /> : <Espacio sesion={sesion} actualizarSesion={cambiar} salir={() => { cambiar(null); }} />;
}

const raiz = document.getElementById("root");
if (raiz === null) throw new Error("Falta el contenedor de la interfaz.");
createRoot(raiz).render(<App />);
