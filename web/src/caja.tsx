import { useState } from "react";
import { api, useDatos, type Caja, type MovimientoCaja, type Sesion, type Usuario } from "./api.ts";
import { aCentimos, fecha, soles } from "./formatos.ts";
import { Campo, Cargando, Dialogo, Estado, Formulario, Icon, Monto, Tabla, Titulo, campo } from "./ui.tsx";

export const rutaCajas = "/api/caja/sesiones";

function Arqueo({ caja }: { caja: Caja }) {
  return <dl className="arqueo">
    <div><dt>Efectivo esperado</dt><dd>{soles(caja.efectivoEsperado)}</dd></div>
    <div><dt>Efectivo contado</dt><dd>{soles(caja.efectivoContado)}</dd></div>
    <div><dt>Diferencia</dt><dd>{soles(caja.diferencia)}</dd></div>
    <div><dt>Tarjeta</dt><dd>{soles(caja.totalTarjeta)}</dd></div>
    <div><dt>Yape</dt><dd>{soles(caja.totalYape)}</dd></div>
  </dl>;
}

function DetalleCaja({ id, cerrar, titular, sesion, actualizar }: {
  id: string; cerrar: () => void; titular: string; sesion: Sesion; actualizar: () => void;
}) {
  const [revision, revisar] = useState(0);
  const caja = useDatos<Caja>(`${rutaCajas}/${id}`, revision);
  const movimientos = useDatos<MovimientoCaja[]>(`${rutaCajas}/${id}/movimientos`);
  return <Dialogo titulo="Detalle de caja" cerrar={cerrar}>
    {caja.datos === undefined ? <Cargando error={caja.error} /> : <>
      <p>{titular} · {fecha(caja.datos.abiertaEn)}</p>
      <Estado activo={caja.datos.estado === "ABIERTA"} si="Abierta" no="Cerrada" />
      <Arqueo caja={caja.datos} />
      {sesion.usuario.rol === "ADMIN" && caja.datos.estado === "ABIERTA" && caja.datos.usuarioId !== sesion.usuario.id &&
        <section className="cierre-ajeno" aria-labelledby="cierre-ajeno"><h3 id="cierre-ajeno">Cerrar la caja de {titular}</h3>
          <p>Cuenta el efectivo e indica por qué la cierras. Quedará registrado en la auditoría.</p>
          <Formulario texto="Cerrar esta caja" guardar={async (datos) => {
            await api(`${rutaCajas}/${id}/cierre`, "POST", {
              efectivoContado: aCentimos(campo(datos, "monto")), motivo: campo(datos, "motivo"),
            });
            revisar((n) => n + 1); actualizar();
          }}><Monto nombre="Efectivo contado (S/)" />
            <Campo nombre="Motivo del cierre"><textarea name="motivo" maxLength={240} required /></Campo>
          </Formulario></section>}
    </>}
    <h3>Movimientos</h3>
    {movimientos.datos === undefined ? <Cargando error={movimientos.error} /> : <Tabla etiqueta="Movimientos de caja"
      filas={movimientos.datos} id={(fila) => fila.id} vacio="No se registraron movimientos." columnas={[
        { nombre: "Fecha", ver: (fila) => fecha(fila.ocurridoEn) },
        { nombre: "Tipo", ver: (fila) => fila.tipo === "INGRESO" ? "Ingreso" : "Egreso" },
        { nombre: "Monto", ver: (fila) => soles(fila.monto) },
        { nombre: "Motivo", ver: (fila) => fila.motivo },
      ]} />}
  </Dialogo>;
}

function Movimiento({ id, cerrar, terminar }: { id: string; cerrar: () => void; terminar: (mensaje: string) => void }) {
  return <Dialogo titulo="Registrar movimiento" cerrar={cerrar}>
    <Formulario texto="Registrar" cancelar={cerrar} guardar={async (datos) => {
      await api(`${rutaCajas}/${id}/movimientos`, "POST", {
        tipo: campo(datos, "tipo"), monto: aCentimos(campo(datos, "monto"), 1), motivo: campo(datos, "motivo"),
      });
      terminar("Movimiento registrado.");
    }}>
      <Campo nombre="Tipo de movimiento"><select name="tipo"><option value="INGRESO">Ingreso</option><option value="EGRESO">Egreso</option></select></Campo>
      <Monto nombre="Monto (S/)" />
      <Campo nombre="Motivo"><textarea name="motivo" maxLength={240} required /></Campo>
    </Formulario>
  </Dialogo>;
}

function HistorialCaja({ filas, sesion, abrir }: { filas: Caja[]; sesion: Sesion; abrir: (id: string, titular: string) => void }) {
  const esAdmin = sesion.usuario.rol === "ADMIN";
  return esAdmin ? <HistorialAdmin filas={filas} sesion={sesion} abrir={abrir} /> : <TablaCaja filas={filas} usuario={sesion.usuario} abrir={abrir} />;
}

function HistorialAdmin({ filas, sesion, abrir }: { filas: Caja[]; sesion: Sesion; abrir: (id: string, titular: string) => void }) {
  const usuarios = useDatos<Usuario[]>("/api/usuarios");
  return <TablaCaja filas={filas} usuario={sesion.usuario} usuarios={usuarios.datos ?? []} abrir={abrir} />;
}

function TablaCaja({ filas, usuario, usuarios = [], abrir }: {
  filas: Caja[]; usuario: Usuario; usuarios?: Usuario[]; abrir: (id: string, titular: string) => void;
}) {
  const titular = (fila: Caja) => fila.usuarioId === usuario.id ? "Mi caja"
    : usuarios.find((u) => u.id === fila.usuarioId)?.nombre ?? "Otro usuario";
  return <Tabla etiqueta="Sesiones de caja" filas={filas} id={(fila) => fila.id} vacio="Aún no hay sesiones de caja." columnas={[
    { nombre: "Caja", ver: titular },
    { nombre: "Apertura", ver: (fila) => fecha(fila.abiertaEn), orden: (fila) => fila.abiertaEn },
    { nombre: "Estado", ver: (fila) => <Estado activo={fila.estado === "ABIERTA"} si="Abierta" no="Cerrada" /> },
    { nombre: "Diferencia", ver: (fila) => soles(fila.diferencia) },
    { nombre: "Detalle", ver: (fila) => <button type="button" className="boton" aria-label={`Ver detalle de ${titular(fila)}: ${fecha(fila.abiertaEn)}`}
      onClick={() => { abrir(fila.id, titular(fila)); }}>Ver detalle</button> },
  ]} />;
}

export function Cajas({ sesion, lista, actualizar }: {
  sesion: Sesion; lista: ReturnType<typeof useDatos<Caja[]>>; actualizar: () => void;
}) {
  const [dialogo, mostrar] = useState<"movimiento" | "cierre" | { id: string; titular: string }>();
  const [mensaje, anunciar] = useState("");
  const [cerrada, fijarCerrada] = useState<Caja>();
  const abierta = lista.datos?.find((fila) => fila.estado === "ABIERTA" && fila.usuarioId === sesion.usuario.id);
  const cerrar = () => { mostrar(undefined); };
  const terminar = (texto: string) => { cerrar(); anunciar(texto); actualizar(); };
  return <>
    <Titulo codigo="Operación / 01" titulo="Caja" detalle="Abre tu turno, registra el efectivo y revisa tus cierres." />
    <p className="solo-lector" role="status">{mensaje}</p>
    {lista.datos === undefined ? <Cargando error={lista.error} /> : <>
      <section className="panel caja-panel" aria-labelledby="turno">
        <div className="caja-contexto">
          <span className="icono-panel"><Icon nombre="caja" /></span>
          <div><Estado activo={abierta !== undefined} si="Caja abierta" no="Caja cerrada" />
            <h2 id="turno">{abierta === undefined ? "Abre tu caja" : "Tu turno está en marcha"}</h2>
            <p>{abierta === undefined ? "Cuenta el efectivo con el que vas a iniciar el turno." : `Abierta el ${fecha(abierta.abiertaEn)}`}</p></div>
        </div>
        {abierta === undefined ? <Formulario clase="apertura" texto="Abrir caja" guardar={async (datos) => {
          await api(rutaCajas, "POST", { montoInicial: aCentimos(campo(datos, "monto")) });
          fijarCerrada(undefined);
          terminar("Caja abierta.");
        }}><Monto nombre="Monto inicial (S/)" /></Formulario> : <>
          <dl className="caja-cifras"><div><dt>Efectivo esperado</dt><dd>{soles(abierta.efectivoEsperado)}</dd></div>
            <div><dt>Monto inicial</dt><dd>{soles(abierta.montoInicial)}</dd></div></dl>
          <div className="acciones"><button type="button" className="boton primario" onClick={() => { mostrar("movimiento"); }}>Registrar movimiento</button>
            <button type="button" className="boton" onClick={() => { mostrar("cierre"); }}>Cerrar caja</button></div>
        </>}
      </section>
      {cerrada !== undefined && <section className="panel"><h2>Arqueo del último cierre</h2><Arqueo caja={cerrada} /></section>}
      <section className="panel" aria-labelledby="historial-caja"><h2 id="historial-caja">Historial de caja</h2>
        <HistorialCaja filas={lista.datos} sesion={sesion} abrir={(id, titular) => { mostrar({ id, titular }); }} />
      </section>
    </>}
    {abierta !== undefined && dialogo === "movimiento" && <Movimiento id={abierta.id} cerrar={cerrar} terminar={terminar} />}
    {abierta !== undefined && dialogo === "cierre" && <Dialogo titulo="Cerrar caja" cerrar={cerrar}>
      <p>Cuenta el efectivo de tu caja. Una vez cerrada, no podrás reabrir esta sesión.</p>
      <Arqueo caja={abierta} />
      <Formulario texto="Confirmar cierre" cancelar={cerrar} guardar={async (datos) => {
        const cierre = await api<Caja>(`${rutaCajas}/${abierta.id}/cierre`, "POST", { efectivoContado: aCentimos(campo(datos, "monto")) });
        fijarCerrada(cierre);
        terminar("Caja cerrada. Revisa el arqueo.");
      }}><Monto nombre="Efectivo contado (S/)" /></Formulario>
    </Dialogo>}
    {typeof dialogo === "object" && <DetalleCaja {...dialogo} sesion={sesion} actualizar={actualizar} cerrar={cerrar} />}
  </>;
}
