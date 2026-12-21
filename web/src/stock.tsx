import { useState } from "react";
import { api, useColeccion, useDatos, type MovimientoStock, type Pagina, type Stock as FilaStock, type Usuario, type VarianteCatalogo } from "./api.ts";
import { fecha } from "./formatos.ts";
import { Buscar, Campo, Cargando, Dialogo, Formulario, Paginar, Tabla, Titulo, campo, entero, useFiltro } from "./ui.tsx";

const inventario = "/api/inventario";
type Accion = "ingresos" | "ajustes" | "minimo";

function StockDetalle({ fila, titulo, cerrar, actualizar }: {
  fila: FilaStock; titulo: string; cerrar: () => void; actualizar: () => void;
}) {
  const [accion, cambiar] = useState<Accion>("ingresos");
  const [revision, revisar] = useState(0);
  const [pagina, ir] = useState(1);
  const [mensaje, anunciar] = useState("");
  const [actual, fijarActual] = useState(fila.stockActual);
  const [minimo, fijarMinimo] = useState(fila.stockMinimo);
  const [clave, reiniciar] = useState(0);
  const ruta = `${inventario}/${fila.varianteId}`;
  const movimientos = useDatos<Pagina<MovimientoStock>>(`${ruta}/movimientos?pagina=${String(pagina)}`, revision);
  const usuarios = useDatos<Usuario[]>("/api/usuarios");
  return <Dialogo titulo={`Stock · ${titulo}`} cerrar={cerrar}>
    <p className="mono">{fila.sku} · {actual} disponibles · mínimo {minimo}</p>
    <p className="solo-lector" role="status">{mensaje}</p>
    <Formulario key={clave} texto={accion === "minimo" ? "Guardar stock mínimo" : "Registrar movimiento"} guardar={async (datos) => {
      const cantidad = entero(datos, "cantidad");
      if (accion === "minimo") {
        await api(`${ruta}/minimo`, "PATCH", { stockMinimo: cantidad });
        fijarMinimo(cantidad);
      } else {
        if (cantidad === 0) throw new Error("El movimiento no puede ser cero.");
        await api(`${ruta}/${accion}`, "POST", { cantidad, motivo: campo(datos, "motivo") });
        fijarActual((n) => n + cantidad);
      }
      actualizar(); revisar((n) => n + 1); ir(1); reiniciar((n) => n + 1); anunciar("Stock actualizado.");
    }}>
      <Campo nombre="Operación"><select name="operacion" value={accion} onChange={(e) => {
        const valor = e.target.value;
        if (valor === "minimo" || valor === "ingresos" || valor === "ajustes") cambiar(valor);
      }}><option value="ingresos">Ingreso</option><option value="ajustes">Ajuste</option><option value="minimo">Stock mínimo</option></select></Campo>
      <Campo nombre={accion === "ajustes" ? "Variación (+/- unidades)" : accion === "minimo" ? "Stock mínimo (unidades)" : "Cantidad (unidades)"}>
        <input key={accion} type="number" name="cantidad" step={1} min={accion === "ajustes" ? -2_147_483_647 : accion === "minimo" ? 0 : 1}
          max={2_147_483_647} defaultValue={accion === "minimo" ? minimo : ""} required />
      </Campo>
      {accion !== "minimo" && <Campo nombre="Motivo"><textarea name="motivo" maxLength={240} required /></Campo>}
    </Formulario>
    <h3>Movimientos de stock</h3>
    {movimientos.datos === undefined ? <Cargando error={movimientos.error} /> : <>
      <Tabla etiqueta="Movimientos de stock" filas={movimientos.datos.datos} id={(f) => f.id} vacio="No se registraron movimientos." columnas={[
        { nombre: "Fecha", ver: (f) => fecha(f.ocurridoEn) },
        { nombre: "Tipo", ver: (f) => f.tipo === "ANULACION" ? "Anulación" : f.tipo.charAt(0) + f.tipo.slice(1).toLowerCase() },
        { nombre: "Cantidad", ver: (f) => `${f.cantidad > 0 ? "+" : ""}${String(f.cantidad)}` },
        { nombre: "Usuario", ver: (f) => usuarios.datos?.find((u) => u.id === f.usuarioId)?.nombre ?? "—" },
        { nombre: "Motivo", ver: (f) => f.motivo },
      ]} /><Paginar pagina={pagina} hayMas={movimientos.datos.hayMas} cambiar={ir} />
    </>}
  </Dialogo>;
}

export function Stock() {
  const [revision, revisar] = useState(0);
  const [bajo, cambiarBajo] = useState(false);
  const [detalle, abrir] = useState<FilaStock>();
  const variantes = useColeccion<VarianteCatalogo>("/api/variantes?incluirInactivos=true");
  const stock = useColeccion<FilaStock>(bajo ? `${inventario}/stock-bajo` : inventario, revision);
  const porId = new Map(variantes.datos?.map((v) => [v.id, v]));
  const titulo = (f: FilaStock) => porId.get(f.varianteId)?.productoNombre ?? f.sku;
  const filtro = useFiltro(stock.datos ?? [], (f) => `${titulo(f)} ${f.sku}`);
  return <>
    <Titulo codigo="Administración / 03" titulo="Stock" detalle="Consulta existencias y registra ingresos o ajustes por variante." />
    <section className="panel" aria-label="Existencias">
      <div className="filtros">
        <Buscar valor={filtro.busqueda} cambiar={filtro.buscar} placeholder="Producto o SKU" />
        <label className="opcion"><input type="checkbox" checked={bajo} onChange={(e) => { cambiarBajo(e.target.checked); filtro.ir(1); }} /> Solo stock bajo</label>
      </div>
      {stock.datos === undefined ? <Cargando error={stock.error} /> : <>
        <Tabla etiqueta="Existencias por variante" filas={filtro.filas} id={(f) => f.varianteId} columnas={[
          { nombre: "Variante", orden: titulo, ver: (f) => <><strong>{titulo(f)}</strong><small className="mono">{f.sku}</small></> },
          { nombre: "Disponible", ver: (f) => f.stockActual, orden: (f) => f.stockActual },
          { nombre: "Mínimo", ver: (f) => f.stockMinimo, orden: (f) => f.stockMinimo },
          { nombre: "Estado", ver: (f) => f.stockActual <= f.stockMinimo ? <span className="estado bajo">Stock bajo</span> : "Disponible" },
          { nombre: "Acción", ver: (f) => <button type="button" className="boton" aria-label={`Gestionar stock de ${f.sku}`} onClick={() => { abrir(f); }}>Gestionar</button> },
        ]} /><Paginar pagina={filtro.pagina} hayMas={filtro.hayMas} cambiar={filtro.ir} />
      </>}
    </section>
    {detalle !== undefined && <StockDetalle fila={detalle} titulo={titulo(detalle)} cerrar={() => { abrir(undefined); }} actualizar={() => { revisar((n) => n + 1); }} />}
  </>;
}
