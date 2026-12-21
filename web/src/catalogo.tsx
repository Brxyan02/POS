import { useState } from "react";
import { api, useColeccion, useDatos, type Categoria, type Pagina, type Producto, type ProductoConVariantes, type Variante } from "./api.ts";
import { aCentimos, soles } from "./formatos.ts";
import { SubirFoto } from "./foto.tsx";
import { Buscar, Campo, Cargando, Dialogo, Estado, Formulario, Icon, Paginar, Tabla, Titulo, campo } from "./ui.tsx";

const rutaProductos = "/api/productos";
const rutaCategorias = "/api/categorias";
const rutaVariantes = "/api/variantes";

function Foto({ producto }: { producto: Producto }) {
  const [rota, fallar] = useState(false);
  return <span className="foto">{producto.imagen === null || rota ? <Icon nombre="chip" />
    : <img src={producto.imagen} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => { fallar(true); }} />}</span>;
}

function leerVariante(datos: FormData, sufijo: string) {
  const lineas = campo(datos, `atributos${sufijo}`).split("\n").filter((linea) => linea.trim() !== "");
  const atributos = new Map<string, string>();
  for (const linea of lineas) {
    const separador = linea.indexOf(":");
    const clave = linea.slice(0, separador).trim();
    const valor = linea.slice(separador + 1).trim();
    if (separador < 1 || clave.length < 1 || clave.length > 60 || valor.length < 1 || valor.length > 120 || atributos.has(clave)) {
      throw new Error("Escribe un atributo por línea con el formato «Nombre: valor», sin repetir nombres.");
    }
    atributos.set(clave, valor);
  }
  return {
    atributos: Object.fromEntries(atributos), precioCentimos: aCentimos(campo(datos, `precio${sufijo}`), 1, 2_147_483_647),
    imagen: campo(datos, `imagen${sufijo}`) || null,
  };
}

function CamposVariante({ sufijo, variante }: { sufijo: string; variante?: Variante }) {
  return <>
    <Campo nombre="Precio con IGV (S/)"><input name={`precio${sufijo}`} inputMode="decimal" pattern="[0-9]+([,.][0-9]{1,2})?"
      defaultValue={variante === undefined ? "" : (variante.precioCentimos / 100).toFixed(2)} required /></Campo>
    <Campo nombre="Atributos (uno por línea)"><textarea name={`atributos${sufijo}`} placeholder="Color: Negro"
      defaultValue={Object.entries(variante?.atributos ?? {}).map(([clave, valor]) => `${clave}: ${valor}`).join("\n")} /></Campo>
    <SubirFoto nombre={`imagen${sufijo}`} texto="Foto de esta variante (opcional)" inicial={variante?.imagen} />
    {variante !== undefined && <Campo nombre="Estado de la variante"><select name="activo" defaultValue={String(variante.activo)}>
      <option value="true">Activa</option><option value="false">Inactiva</option>
    </select></Campo>}
  </>;
}

function ProductoForm({ categorias, producto, guardar }: {
  categorias: Categoria[]; producto?: Producto; guardar: () => void;
}) {
  const [cantidad, fijarCantidad] = useState(1);
  if (categorias.length === 0) return <p className="aviso">Crea una categoría antes de registrar productos.</p>;
  return <Formulario texto={producto === undefined ? "Crear producto" : "Guardar producto"} guardar={async (datos) => {
    const campos = {
      nombre: campo(datos, "nombre"), marca: campo(datos, "marca"), categoriaId: campo(datos, "categoria"),
      descripcion: campo(datos, "descripcion"), imagen: campo(datos, "imagen") || null,
    };
    if (producto === undefined) {
      await api(rutaProductos, "POST", { ...campos, variantes: Array.from({ length: cantidad }, (_, i) => leerVariante(datos, String(i))) });
    } else await api(`${rutaProductos}/${producto.id}`, "PATCH", { ...campos, activo: campo(datos, "activo") === "true" });
    guardar();
  }}>
    <div className="campos-dobles">
      <Campo nombre="Nombre"><input name="nombre" maxLength={120} defaultValue={producto?.nombre} required /></Campo>
      <Campo nombre="Marca"><input name="marca" maxLength={120} defaultValue={producto?.marca} required /></Campo>
      <Campo nombre="Categoría"><select name="categoria" defaultValue={producto?.categoriaId ?? ""} required>
        <option value="" disabled>Selecciona una categoría</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select></Campo>
      {producto !== undefined && <Campo nombre="Estado del producto"><select name="activo" defaultValue={String(producto.activo)}>
        <option value="true">Activo</option><option value="false">Inactivo</option>
      </select></Campo>}
    </div>
    <Campo nombre="Descripción"><textarea name="descripcion" defaultValue={producto?.descripcion} maxLength={2000} /></Campo>
    <SubirFoto nombre="imagen" texto="Foto del producto" inicial={producto?.imagen} />
    {producto === undefined && <>
      {Array.from({ length: cantidad }, (_, i) => <fieldset className="grupo-form" key={i}><legend>Variante {i + 1}</legend>
        <CamposVariante sufijo={String(i)} /></fieldset>)}
      <div className="acciones"><button className="boton" type="button" disabled={cantidad >= 100}
        onClick={() => { fijarCantidad(cantidad + 1); }}>Agregar otra variante</button>
      {cantidad > 1 && <button className="boton" type="button" onClick={() => { fijarCantidad(cantidad - 1); }}>Quitar última variante</button>}</div>
    </>}
  </Formulario>;
}

function Variantes({ producto, recargar }: { producto: ProductoConVariantes; recargar: () => void }) {
  const [editando, editar] = useState<Variante | "nueva">();
  const variante = typeof editando === "object" ? editando : undefined;
  return <section className="variantes" aria-label="Variantes del producto">
    <h3>Variantes</h3>
    <Tabla etiqueta="Variantes" filas={producto.variantes} id={(fila) => fila.id} columnas={[
      { nombre: "SKU y barras", ver: (fila) => <><strong>{fila.sku}</strong><small>{fila.codigoBarras}</small></> },
      { nombre: "Atributos", ver: (fila) => Object.entries(fila.atributos).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—" },
      { nombre: "Precio", ver: (fila) => soles(fila.precioCentimos) },
      { nombre: "Estado", ver: (fila) => <Estado activo={fila.activo} si="Activa" no="Inactiva" /> },
      { nombre: "Acción", ver: (fila) => <button className="boton" type="button" onClick={() => { editar(fila); }}>Editar {fila.sku}</button> },
    ]} />
    {editando === undefined ? <button className="boton" type="button" onClick={() => { editar("nueva"); }}>Agregar variante</button>
      : <Formulario key={variante?.id ?? "nueva"} texto={variante === undefined ? "Crear variante" : "Guardar variante"} cancelar={() => { editar(undefined); }}
        guardar={async (datos) => {
          const campos = leerVariante(datos, "");
          if (variante === undefined) await api(rutaVariantes, "POST", { ...campos, productoId: producto.id });
          else await api(`${rutaVariantes}/${variante.id}`, "PATCH", { ...campos, activo: campo(datos, "activo") === "true" });
          editar(undefined);
          recargar();
        }}>
        <h3>{variante === undefined ? "Nueva variante" : `Editar ${variante.sku}`}</h3>
        <CamposVariante sufijo="" {...(variante !== undefined && { variante })} />
      </Formulario>}
  </section>;
}

function DetalleProducto({ id, cerrar, categorias, actualizar }: {
  id: string; cerrar: () => void; categorias: Categoria[]; actualizar: () => void;
}) {
  const [revision, revisar] = useState(0);
  const [editar, cambiar] = useState(false);
  const [mensaje, anunciar] = useState("");
  const resultado = useDatos<ProductoConVariantes>(`${rutaProductos}/${id}?incluirInactivos=true`, revision);
  const producto = resultado.datos;
  return <Dialogo titulo={producto?.nombre ?? "Detalle de producto"} cerrar={cerrar}>
    {producto === undefined ? <Cargando error={resultado.error} /> : <>
      <p role="status" className="solo-lector">{mensaje}</p>
      {editar ? <ProductoForm categorias={categorias} producto={producto} guardar={() => {
        cambiar(false); revisar((n) => n + 1); actualizar(); anunciar("Producto actualizado.");
      }} /> : <div className="producto-detalle"><Foto key={producto.imagen} producto={producto} /><div>
        <p>{producto.marca} · {categorias.find((c) => c.id === producto.categoriaId)?.nombre ?? "Categoría"}</p>
        {producto.descripcion !== "" && <p>{producto.descripcion}</p>}
        <button className="boton" type="button" onClick={() => { cambiar(true); }}>Editar producto</button>
      </div></div>}
      <Variantes producto={producto} recargar={() => { revisar((n) => n + 1); anunciar("Variante guardada."); }} />
    </>}
  </Dialogo>;
}

function Categorias({ filas, cerrar, recargar }: { filas: Categoria[]; cerrar: () => void; recargar: () => void }) {
  const [categoria, editar] = useState<Categoria>();
  const [clave, reiniciar] = useState(0);
  const [mensaje, anunciar] = useState("");
  return <Dialogo titulo="Categorías" cerrar={cerrar}>
    <p className="solo-lector" role="status">{mensaje}</p>
    <Tabla etiqueta="Categorías" filas={filas} id={(fila) => fila.id} columnas={[
      { nombre: "Categoría", ver: (fila) => fila.nombre, orden: (fila) => fila.nombre },
      { nombre: "Acción", ver: (fila) => <button type="button" className="boton" onClick={() => { editar(fila); }}>Editar {fila.nombre}</button> },
    ]} />
    <Formulario key={`${categoria?.id ?? "nueva"}-${String(clave)}`} texto={categoria === undefined ? "Crear categoría" : "Guardar categoría"}
      cancelar={categoria === undefined ? undefined : () => { editar(undefined); }} guardar={async (datos) => {
        await api(categoria === undefined ? rutaCategorias : `${rutaCategorias}/${categoria.id}`,
          categoria === undefined ? "POST" : "PATCH", { nombre: campo(datos, "nombre") });
        recargar(); editar(undefined); reiniciar((n) => n + 1); anunciar("Categoría guardada.");
      }}>
      <Campo nombre={categoria === undefined ? "Nombre de la nueva categoría" : "Editar nombre de categoría"}>
        <input name="nombre" maxLength={120} defaultValue={categoria?.nombre} required />
      </Campo>
    </Formulario>
  </Dialogo>;
}

export function Catalogo() {
  const [busqueda, buscar] = useState("");
  const [pagina, ir] = useState(1);
  const [grilla, mostrarGrilla] = useState(false);
  const [inactivos, mostrarInactivos] = useState(true);
  const [vista, abrir] = useState<{ tipo: "categorias" | "nuevo" } | { tipo: "detalle"; id: string }>();
  const [revision, revisar] = useState(0);
  const [mensaje, anunciar] = useState("");
  const categorias = useColeccion<Categoria>(rutaCategorias, revision);
  const productos = useDatos<Pagina<Producto>>(`${rutaProductos}?pagina=${String(pagina)}&incluirInactivos=${String(inactivos)}&q=${encodeURIComponent(busqueda.trim())}`, revision);
  const actualizar = () => { revisar((n) => n + 1); };
  const cerrar = () => { abrir(undefined); };
  const detalle = (id: string) => { abrir({ tipo: "detalle", id }); };
  const categoria = (fila: Producto) => categorias.datos?.find((c) => c.id === fila.categoriaId)?.nombre ?? "—";
  return <>
    <Titulo titulo="Catálogo"
      acciones={<div className="acciones"><button type="button" className="boton" onClick={() => { abrir({ tipo: "categorias" }); }}>Categorías</button>
        <button type="button" className="boton primario" onClick={() => { abrir({ tipo: "nuevo" }); }}><Icon nombre="mas" /> Nuevo producto</button></div>} />
    <p className="solo-lector" role="status">{mensaje}</p>
    <section className="panel" aria-label="Productos">
      <div className="filtros"><Buscar valor={busqueda} cambiar={(q) => { buscar(q); ir(1); }} placeholder="Nombre, marca, SKU o barras" />
        <label className="opcion"><input type="checkbox" checked={inactivos} onChange={(e) => { mostrarInactivos(e.target.checked); ir(1); }} /> Incluir inactivos</label>
        <button className="boton" type="button" aria-pressed={grilla} onClick={() => { mostrarGrilla(!grilla); }}><Icon nombre="catalogo" /> Vista en tarjetas</button>
      </div>
      {productos.datos === undefined ? <Cargando error={productos.error} /> : <>
        {grilla && productos.datos.datos.length > 0 ? <ul className="productos-grilla">
          {productos.datos.datos.map((fila) => <li key={fila.id}><Foto key={fila.imagen} producto={fila} /><div><small>{fila.marca}</small>
            <strong>{fila.nombre}</strong><Estado activo={fila.activo} /><button className="boton" type="button" onClick={() => { detalle(fila.id); }}>Ver producto</button></div></li>)}
        </ul> : <Tabla etiqueta="Productos del catálogo" filas={productos.datos.datos} id={(fila) => fila.id} columnas={[
          { nombre: "Producto", orden: (fila) => fila.nombre, ver: (fila) => <div className="producto-fila"><Foto key={fila.imagen} producto={fila} />
            <div><strong>{fila.nombre}</strong><small>{fila.marca}</small></div></div> },
          { nombre: "Categoría", ver: categoria, orden: categoria },
          { nombre: "Estado", ver: (fila) => <Estado activo={fila.activo} /> },
          { nombre: "Acción", ver: (fila) => <button className="boton" type="button" aria-label={`Ver ${fila.nombre}`} onClick={() => { detalle(fila.id); }}>Ver producto</button> },
        ]} />}
        <Paginar pagina={pagina} hayMas={productos.datos.hayMas} cambiar={ir} />
      </>}
    </section>
    {vista?.tipo === "detalle" && <DetalleProducto id={vista.id} categorias={categorias.datos ?? []} actualizar={actualizar} cerrar={cerrar} />}
    {vista?.tipo === "nuevo" && <Dialogo titulo="Nuevo producto" cerrar={cerrar}>
      {categorias.datos === undefined ? <Cargando error={categorias.error} /> : <ProductoForm categorias={categorias.datos} guardar={() => {
        cerrar(); actualizar(); anunciar("Producto creado.");
      }} />}
    </Dialogo>}
    {vista?.tipo === "categorias" && (categorias.datos === undefined
      ? <Dialogo titulo="Categorías" cerrar={cerrar}><Cargando error={categorias.error} /></Dialogo>
      : <Categorias filas={categorias.datos} cerrar={cerrar} recargar={actualizar} />)}
  </>;
}
