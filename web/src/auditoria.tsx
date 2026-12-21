import { useState } from "react";
import { useDatos, type Pagina, type Usuario } from "./api.ts";
import { fecha } from "./formatos.ts";
import { Campo, Cargando, Paginar, Tabla, Titulo, campo } from "./ui.tsx";

interface Evento {
  id: string; usuarioNombre: string; accion: string; entidad: string; entidadId: string; ocurridoEn: string;
  anterior: Record<string, unknown> | null; nuevo: Record<string, unknown> | null;
}

const ACCIONES = [
  "SESION_INICIADA", "SESION_CERRADA", "USUARIO_CREADO", "USUARIO_MODIFICADO", "CATEGORIA_CREADA", "CATEGORIA_MODIFICADA",
  "PRODUCTO_CREADO", "PRODUCTO_MODIFICADO", "PRODUCTO_DESACTIVADO", "PRODUCTO_REACTIVADO", "VARIANTE_CREADA",
  "VARIANTE_MODIFICADA", "VARIANTE_PRECIO_CAMBIADO", "VARIANTE_DESACTIVADA", "VARIANTE_REACTIVADA", "STOCK_INGRESO",
  "STOCK_AJUSTE", "STOCK_MINIMO_CAMBIADO", "REGLA_DESCUENTO_CREADA", "REGLA_DESCUENTO_MODIFICADA",
  "REGLA_DESCUENTO_DESACTIVADA", "REGLA_DESCUENTO_REACTIVADA", "CAJA_ABIERTA", "CAJA_INGRESO", "CAJA_EGRESO",
  "CAJA_REEMBOLSO", "CAJA_CERRADA", "VENTA_COMPLETADA", "VENTA_DESCUENTO_APLICADO", "VENTA_ANULADA",
];
const ENTIDADES = new Map([
  ["usuario", "Usuario"], ["categoria", "Categoría"], ["producto", "Producto"], ["variante", "Variante"],
  ["regla_descuento", "Regla de descuento"], ["sesion_caja", "Sesión de caja"], ["venta", "Venta"],
]);

const legible = (texto: string) => {
  const frase = texto.replaceAll("_", " ").toLocaleLowerCase("es-PE");
  return frase.charAt(0).toLocaleUpperCase("es-PE") + frase.slice(1);
};

function Valores({ titulo, valores, personas }: { titulo: string; valores: Record<string, unknown>; personas: Map<string, string> }) {
  return <p><strong>{titulo}:</strong> {Object.entries(valores).map(([clave, valor]) =>
    `${clave}: ${typeof valor === "string" ? personas.get(valor) ?? valor : JSON.stringify(valor)}`).join(" · ")}</p>;
}

function Eventos({ consulta, personas }: { consulta: string; personas: Map<string, string> }) {
  const [pagina, ir] = useState(1);
  const eventos = useDatos<Pagina<Evento>>(`/api/auditoria?pagina=${String(pagina)}${consulta}`);
  if (eventos.datos === undefined) return <Cargando error={eventos.error} />;
  return <>
    <Tabla etiqueta="Eventos de auditoría" filas={eventos.datos.datos} id={(e) => e.id} vacio="No hay eventos con esos filtros." columnas={[
      { nombre: "Fecha", ver: (e) => fecha(e.ocurridoEn) },
      { nombre: "Usuario", ver: (e) => e.usuarioNombre },
      { nombre: "Acción", ver: (e) => legible(e.accion) },
      { nombre: "Entidad", ver: (e) => <>{ENTIDADES.get(e.entidad) ?? legible(e.entidad)}<small className="mono">{e.entidadId.slice(0, 8)}</small></> },
      { nombre: "Cambio", ver: (e) => e.anterior === null && e.nuevo === null ? "—" : <details className="cambio"><summary>Ver cambio</summary>
        {e.anterior !== null && <Valores titulo="Antes" valores={e.anterior} personas={personas} />}
        {e.nuevo !== null && <Valores titulo="Después" valores={e.nuevo} personas={personas} />}</details> },
    ]} />
    <Paginar pagina={pagina} hayMas={eventos.datos.hayMas} cambiar={ir} />
  </>;
}

export function Auditoria() {
  const [filtro, filtrar] = useState({ consulta: "", vez: 0 });
  const usuarios = useDatos<Usuario[]>("/api/usuarios");
  return <>
    <Titulo codigo="Administración / Auditoría" titulo="Auditoría" detalle="Lo que hizo cada usuario. Los eventos no se editan ni se borran." />
    <form className="panel filtros" onSubmit={(e) => {
      e.preventDefault();
      const datos = new FormData(e.currentTarget);
      const parametros = new URLSearchParams();
      for (const clave of ["usuarioId", "accion", "entidad", "desde", "hasta"]) {
        const valor = campo(datos, clave);
        if (valor !== "") parametros.set(clave, valor);
      }
      filtrar({ consulta: parametros.size === 0 ? "" : `&${parametros.toString()}`, vez: filtro.vez + 1 });
    }}>
      <Campo nombre="Usuario"><select name="usuarioId"><option value="">Todos</option>
        {usuarios.datos?.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select></Campo>
      <Campo nombre="Acción"><select name="accion"><option value="">Todas</option>
        {ACCIONES.map((a) => <option key={a} value={a}>{legible(a)}</option>)}</select></Campo>
      <Campo nombre="Entidad"><select name="entidad"><option value="">Todas</option>
        {[...ENTIDADES].map(([clave, nombre]) => <option key={clave} value={clave}>{nombre}</option>)}</select></Campo>
      <Campo nombre="Desde"><input type="date" name="desde" /></Campo>
      <Campo nombre="Hasta"><input type="date" name="hasta" /></Campo>
      <button type="submit" className="boton primario">Filtrar</button>
    </form>
    <section className="panel eventos" aria-label="Eventos"><Eventos key={filtro.vez} consulta={filtro.consulta}
      personas={new Map(usuarios.datos?.map((u) => [u.id, u.nombre]))} /></section>
  </>;
}
