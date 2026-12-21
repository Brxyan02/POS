import { useState } from "react";
import { api, useColeccion, type Regla, type VarianteCatalogo } from "./api.ts";
import { aCentimos, desdeHoraLima, fecha, horaLima, soles } from "./formatos.ts";
import { Buscar, Campo, Cargando, Dialogo, Estado, Formulario, Icon, Monto, Paginar, Tabla, Titulo, campo, entero, useFiltro } from "./ui.tsx";

const ruta = "/api/descuentos";

function ReglaForm({ regla, variantes, cerrar, guardada }: {
  regla?: Regla; variantes: VarianteCatalogo[]; cerrar: () => void; guardada: () => void;
}) {
  const [item, cambiarItem] = useState(regla?.objetivo === "ITEM");
  const [cliente, cambiarCliente] = useState(regla?.audiencia === "CLIENTE");
  const [porcentaje, cambiarPorcentaje] = useState(regla?.tipo !== "MONTO");
  return <Dialogo titulo={regla === undefined ? "Nueva regla de descuento" : "Editar regla de descuento"} cerrar={cerrar}>
    <Formulario texto={regla === undefined ? "Crear regla" : "Guardar regla"} cancelar={cerrar} guardar={async (datos) => {
      const desde = desdeHoraLima(campo(datos, "desde"));
      const hasta = desdeHoraLima(campo(datos, "hasta"));
      if (desde !== null && hasta !== null && desde > hasta) throw new Error("La fecha de fin debe ser igual o posterior al inicio.");
      await api(regla === undefined ? ruta : `${ruta}/${regla.id}`, regla === undefined ? "POST" : "PATCH", {
        objetivo: item ? "ITEM" : "VENTA", varianteId: item ? campo(datos, "variante") : null,
        audiencia: cliente ? "CLIENTE" : "TODOS", dni: cliente ? campo(datos, "dni") : null,
        tipo: porcentaje ? "PORCENTAJE" : "MONTO",
        valor: porcentaje ? entero(datos, "porcentaje") : aCentimos(campo(datos, "monto"), 1, 2_147_483_647),
        desde, hasta, activa: campo(datos, "estado") === "true",
      });
      guardada();
    }}>
      <Campo nombre="Aplica a"><select value={item ? "ITEM" : "VENTA"} onChange={(e) => { cambiarItem(e.target.value === "ITEM"); }}>
        <option value="VENTA">Total de la venta</option><option value="ITEM">Una variante</option>
      </select></Campo>
      {item && <Campo nombre="Variante"><select name="variante" defaultValue={regla?.varianteId ?? ""} required>
        <option value="" disabled>Selecciona una variante</option>
        {variantes.map((v) => <option key={v.id} value={v.id}>{v.sku} · {v.productoNombre}</option>)}
      </select></Campo>}
      <Campo nombre="Audiencia"><select value={cliente ? "CLIENTE" : "TODOS"} onChange={(e) => { cambiarCliente(e.target.value === "CLIENTE"); }}>
        <option value="TODOS">Todos</option><option value="CLIENTE">Cliente por DNI</option>
      </select></Campo>
      {cliente && <Campo nombre="DNI del cliente"><input name="dni" defaultValue={regla?.dni ?? ""} inputMode="numeric" pattern="[0-9]{8}" maxLength={8} required /></Campo>}
      <div className="campos-dobles">
        <Campo nombre="Tipo de descuento"><select value={porcentaje ? "PORCENTAJE" : "MONTO"} onChange={(e) => { cambiarPorcentaje(e.target.value === "PORCENTAJE"); }}>
          <option value="PORCENTAJE">Porcentaje</option><option value="MONTO">Monto fijo</option>
        </select></Campo>
        {porcentaje ? <Campo nombre="Porcentaje (%)"><input type="number" name="porcentaje" min={1} max={100} step={1} required
          defaultValue={regla?.tipo === "PORCENTAJE" ? regla.valor : ""} /></Campo>
          : <Monto nombre="Descuento (S/)" predeterminado={regla?.tipo === "MONTO" ? (regla.valor / 100).toFixed(2) : ""} />}
        <Campo nombre="Desde (hora de Lima)"><input type="datetime-local" name="desde" step="0.001" defaultValue={horaLima(regla?.desde ?? null)} /></Campo>
        <Campo nombre="Hasta (hora de Lima)"><input type="datetime-local" name="hasta" step="0.001" defaultValue={horaLima(regla?.hasta ?? null)} /></Campo>
      </div>
      <Campo nombre="Estado"><select name="estado" defaultValue={String(regla?.activa ?? true)}>
        <option value="true">Activa</option><option value="false">Inactiva</option>
      </select></Campo>
    </Formulario>
  </Dialogo>;
}

export function Descuentos() {
  const [revision, revisar] = useState(0);
  const [editor, abrir] = useState<"nuevo" | Regla>();
  const [mensaje, anunciar] = useState("");
  const reglas = useColeccion<Regla>(ruta, revision);
  const variantes = useColeccion<VarianteCatalogo>("/api/variantes?incluirInactivos=true");
  const alcance = (regla: Regla) => regla.objetivo === "VENTA" ? "Total de la venta"
    : variantes.datos?.find((v) => v.id === regla.varianteId)?.sku ?? "Una variante";
  const audiencia = (regla: Regla) => regla.audiencia === "CLIENTE" ? `DNI ${regla.dni ?? ""}` : "Todos";
  const filtro = useFiltro(reglas.datos ?? [], (r) => `${alcance(r)} ${audiencia(r)} ${r.tipo}`);
  return <>
    <Titulo codigo="Administración / 04" titulo="Descuentos" detalle="Configura las reglas que se aplicarán al cobrar. No son acumulables."
      acciones={<button className="boton primario" type="button" onClick={() => { abrir("nuevo"); }}><Icon nombre="mas" /> Nueva regla</button>} />
    <p className="solo-lector" role="status">{mensaje}</p>
    <section className="panel" aria-label="Reglas de descuento">
      <div className="filtros"><Buscar valor={filtro.busqueda} cambiar={filtro.buscar} placeholder="Objetivo, DNI o tipo" /></div>
      {reglas.datos === undefined ? <Cargando error={reglas.error} /> : <>
        <Tabla etiqueta="Reglas de descuento" filas={filtro.filas} id={(r) => r.id} vacio="Aún no hay reglas de descuento." columnas={[
          { nombre: "Aplica a", ver: alcance, orden: alcance },
          { nombre: "Audiencia", ver: audiencia },
          { nombre: "Descuento", ver: (r) => r.tipo === "MONTO" ? soles(r.valor) : `${String(r.valor)} %` },
          { nombre: "Vigencia", ver: (r) => r.desde === null && r.hasta === null ? "Sin límite"
            : <>{r.desde !== null && <div>Desde {fecha(r.desde)}</div>}{r.hasta !== null && <div>Hasta {fecha(r.hasta)}</div>}</> },
          { nombre: "Estado", ver: (r) => <Estado activo={r.activa} si="Activa" no="Inactiva" /> },
          { nombre: "Acción", ver: (r) => <button className="boton" type="button" onClick={() => { abrir(r); }}>Editar regla</button> },
        ]} /><Paginar pagina={filtro.pagina} hayMas={filtro.hayMas} cambiar={filtro.ir} />
      </>}
    </section>
    {editor !== undefined && (variantes.datos === undefined
      ? <Dialogo titulo="Regla de descuento" cerrar={() => { abrir(undefined); }}><Cargando error={variantes.error} /></Dialogo>
      : <ReglaForm variantes={variantes.datos} {...(typeof editor === "object" && { regla: editor })} cerrar={() => { abrir(undefined); }}
        guardada={() => { abrir(undefined); revisar((n) => n + 1); anunciar("Regla guardada."); }} />)}
  </>;
}
