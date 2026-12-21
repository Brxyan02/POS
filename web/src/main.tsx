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
import { CambiarClave } from "./clave.tsx";
import { Campo, Cargando, Formulario, Icon, Marca, campo, literal, type Icono } from "./ui.tsx";
import { aplicarTemaInicial, BotonTema } from "./tema.tsx";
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

const MODO_PEDIDO = "baratazo:modo";

function pedirModo(modo: Modo) {
  sessionStorage.setItem(MODO_PEDIDO, modo);
}

async function aplicarModoPedido(sesion: Sesion, avisar: (aviso: string) => void): Promise<Sesion> {
  if (sesion.usuario.debeCambiarClave) return sesion;
  const pedido = sessionStorage.getItem(MODO_PEDIDO);
  sessionStorage.removeItem(MODO_PEDIDO);
  if (pedido !== "ADMIN" && pedido !== "CAJA") return sesion;
  if (sesion.usuario.rol !== "ADMIN") {
    if (pedido === "ADMIN") avisar("Tu cuenta es de cajero: entraste a Caja.");
    return sesion;
  }
  return sesion.modo === pedido ? sesion : api<Sesion>("/api/sesion/modo", "PUT", { modo: pedido });
}

function Ingreso({ aviso, ingresado }: { aviso: string; ingresado: () => void }) {
  const errorIngreso = new URLSearchParams(window.location.search).get("ingreso") === "no-disponible"
    ? "No se pudo iniciar sesión. Verifica que tu cuenta esté autorizada e inténtalo de nuevo." : "";
  const detalle = aviso || errorIngreso;
  const [destino, elegir] = useState<Modo>("CAJA");
  return <main className="ingreso">
    <div className="ingreso-caja">
      <Marca />
      <h1>Inicia sesión</h1>
      {detalle !== "" && <p role="alert" className="aviso error">{detalle}</p>}
      <div className="modos" role="group" aria-label="Cómo vas a trabajar">
        <button type="button" aria-pressed={destino === "CAJA"} onClick={() => { elegir("CAJA"); }}>Caja</button>
        <button type="button" aria-pressed={destino === "ADMIN"} onClick={() => { elegir("ADMIN"); }}>Administrador</button>
      </div>
      <Formulario texto="Ingresar" guardar={async (datos) => {
        await api("/auth/clave", "POST", { usuario: campo(datos, "usuario"), clave: literal(datos, "clave") });
        pedirModo(destino);
        ingresado();
      }}>
        <Campo nombre="Usuario"><input name="usuario" autoComplete="username" autoCapitalize="none" spellCheck={false}
          pattern="[A-Za-z0-9._\-]{3,30}" maxLength={30} required /></Campo>
        <Campo nombre="Contraseña"><input type="password" name="clave" autoComplete="current-password" maxLength={128} required /></Campo>
      </Formulario>
      <a className="boton ingreso-boton" href="/auth/google" onClick={() => { pedirModo(destino); }}>Entrar con Google</a>
      <BotonTema />
    </div>
  </main>;
}

function ClaveTemporal({ sesion, lista, salir }: { sesion: Sesion; lista: () => void; salir: () => void }) {
  const [error, fallar] = useState("");
  return <main className="ingreso">
    <div className="ingreso-caja">
      <Marca />
      <h1>Crea tu contraseña</h1>
      <p>Hola, {sesion.usuario.nombre}. Estás usando una contraseña temporal; cámbiala para continuar.</p>
      {error !== "" && <p role="alert" className="aviso error">{error}</p>}
      <CambiarClave usuario={sesion.usuario.usuario ?? ""} texto="Guardar y entrar" guardada={lista} />
      <button type="button" className="boton" onClick={() => {
        void api("/api/sesion", "DELETE").then(salir, (e: unknown) => { fallar(mensajeError(e)); });
      }}>Salir</button>
    </div>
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

function Espacio({ sesion, actualizarSesion, salir, avisoIngreso }: {
  sesion: Sesion; actualizarSesion: (sesion: Sesion) => void; salir: () => void; avisoIngreso: string;
}) {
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
        {secciones.filter(({ id }) => id !== "perfil").map(({ id, nombre }) => <button key={id} type="button" aria-current={seccion.id === id ? "page" : undefined}
          onClick={() => { navegar(id); }}>
          <Icon nombre={id} /><span>{nombre}</span>
        </button>)}
      </nav>
      <div className="riel-pie">
        <BotonTema />
        {sesion.usuario.rol === "ADMIN" && <div className="modos" role="group" aria-label="Modo de trabajo">
          <button type="button" disabled={ocupado} aria-pressed={sesion.modo === "CAJA"} onClick={() => { modo("CAJA"); }}>Modo caja</button>
          <button type="button" disabled={ocupado} aria-pressed={sesion.modo === "ADMIN"} onClick={() => { modo("ADMIN"); }}>Modo admin</button>
        </div>}
        <div className="usuario">
          <button type="button" className="cuenta" aria-current={seccion.id === "perfil" ? "page" : undefined}
            aria-label={`Perfil de ${sesion.usuario.nombre}`} onClick={() => { navegar("perfil"); }}>
            <span className="avatar" aria-hidden="true">{sesion.usuario.nombre.slice(0, 1).toLocaleUpperCase("es-PE")}</span>
            <span><strong>{sesion.usuario.nombre}</strong><small>{sesion.usuario.rol === "ADMIN" ? "Administrador" : "Cajero"}</small></span>
          </button>
          <button className="salir" type="button" aria-label="Salir" title="Salir" disabled={ocupado} onClick={cerrarSesion}><Icon nombre="salir" /></button>
        </div>
      </div>
    </aside>
    <div className="espacio">
      <main className="contenido" id="contenido" tabIndex={-1} ref={principal}>
        <p className="solo-lector" role="status">{mensaje}</p>
        {avisoIngreso !== "" && <p role="status" className="aviso">{avisoIngreso}</p>}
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
  const [avisoIngreso, avisarIngreso] = useState("");
  const [error, fallar] = useState("");
  const [intento, reintentar] = useState(0);
  useEffect(() => observarSesionExpirada(() => { avisar("Tu sesión venció. Vuelve a ingresar."); cambiar(null); }), []);
  useEffect(() => {
    const control = new AbortController();
    void api<Sesion>("/api/sesion", "GET", undefined, control.signal).then(
      async (datos) => {
        const lista = await aplicarModoPedido(datos, avisarIngreso).catch(() => datos);
        if (!control.signal.aborted) cambiar(lista);
      },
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
  const recargar = () => { avisar(""); fallar(""); cambiar(undefined); reintentar((n) => n + 1); };
  const salir = () => { avisarIngreso(""); cambiar(null); };
  if (sesion === null) return <Ingreso aviso={aviso} ingresado={recargar} />;
  if (sesion.usuario.debeCambiarClave) return <ClaveTemporal sesion={sesion} lista={recargar} salir={salir} />;
  return <Espacio sesion={sesion} avisoIngreso={avisoIngreso} actualizarSesion={cambiar} salir={salir} />;
}

aplicarTemaInicial();
const raiz = document.getElementById("root");
if (raiz === null) throw new Error("Falta el contenedor de la interfaz.");
createRoot(raiz).render(<App />);
