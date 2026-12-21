import { useState } from "react";
import { api, useDatos, type Usuario } from "./api.ts";
import { Buscar, Campo, Cargando, Dialogo, Estado, Formulario, Icon, Paginar, Tabla, Titulo, campo, useFiltro } from "./ui.tsx";

const ruta = "/api/usuarios";
const nombreRol = (usuario: Usuario) => usuario.rol === "ADMIN" ? "Administrador" : "Cajero";

export function Usuarios({ actualizarSesion }: { actualizarSesion: () => void }) {
  const [revision, revisar] = useState(0);
  const [editor, abrir] = useState<"nuevo" | Usuario>();
  const [mensaje, anunciar] = useState("");
  const usuarios = useDatos<Usuario[]>(ruta, revision);
  const filtro = useFiltro(usuarios.datos ?? [], (u) => `${u.nombre} ${u.correo} ${nombreRol(u)}`);
  const usuario = typeof editor === "object" ? editor : undefined;
  return <>
    <Titulo codigo="Administración / 05" titulo="Usuarios" detalle="Autoriza cuentas de Google y asigna permisos al personal."
      acciones={<button className="boton primario" type="button" onClick={() => { abrir("nuevo"); }}><Icon nombre="mas" /> Autorizar usuario</button>} />
    <p className="solo-lector" role="status">{mensaje}</p>
    <section className="panel" aria-label="Usuarios autorizados">
      <div className="filtros"><Buscar valor={filtro.busqueda} cambiar={filtro.buscar} placeholder="Nombre, correo o rol" /></div>
      {usuarios.datos === undefined ? <Cargando error={usuarios.error} /> : <>
        <Tabla etiqueta="Usuarios autorizados" filas={filtro.filas} id={(u) => u.id} columnas={[
          { nombre: "Usuario", orden: (u) => u.nombre, ver: (u) => <><strong>{u.nombre}</strong><small>{u.correo}</small></> },
          { nombre: "Rol", orden: nombreRol, ver: nombreRol },
          { nombre: "Estado", ver: (u) => <Estado activo={u.activo} /> },
          { nombre: "Acción", ver: (u) => <button className="boton" type="button" aria-label={`Editar a ${u.nombre}`} onClick={() => { abrir(u); }}>Editar</button> },
        ]} /><Paginar pagina={filtro.pagina} hayMas={filtro.hayMas} cambiar={filtro.ir} />
      </>}
    </section>
    {editor !== undefined && <Dialogo titulo={usuario === undefined ? "Autorizar usuario" : "Editar usuario"} cerrar={() => { abrir(undefined); }}>
      <Formulario texto={usuario === undefined ? "Autorizar" : "Guardar usuario"} cancelar={() => { abrir(undefined); }} guardar={async (datos) => {
        const campos = { nombre: campo(datos, "nombre"), rol: campo(datos, "rol") };
        if (usuario === undefined) await api(ruta, "POST", { ...campos, correo: campo(datos, "correo") });
        else await api(`${ruta}/${usuario.id}`, "PATCH", { ...campos, activo: campo(datos, "estado") === "true" });
        abrir(undefined); revisar((n) => n + 1); anunciar("Usuario guardado."); actualizarSesion();
      }}>
        <Campo nombre="Nombre"><input name="nombre" defaultValue={usuario?.nombre} maxLength={120} required /></Campo>
        {usuario === undefined ? <Campo nombre="Correo de Google"><input type="email" name="correo" required /></Campo>
          : <Campo nombre="Correo de Google"><input type="email" value={usuario.correo} readOnly /></Campo>}
        <Campo nombre="Rol"><select name="rol" defaultValue={usuario?.rol ?? "CAJERO"}>
          <option value="CAJERO">Cajero</option><option value="ADMIN">Administrador</option>
        </select></Campo>
        {usuario !== undefined && <Campo nombre="Estado"><select name="estado" defaultValue={String(usuario.activo)}>
          <option value="true">Activo</option><option value="false">Inactivo</option>
        </select></Campo>}
      </Formulario>
    </Dialogo>}
  </>;
}
