import { useState } from "react";
import { api, mensajeError, useDatos, type Usuario } from "./api.ts";
import { Buscar, Campo, Cargando, Dialogo, Estado, Formulario, Icon, Paginar, Tabla, Titulo, campo, useFiltro } from "./ui.tsx";

const ruta = "/api/usuarios";
const nombreRol = (usuario: Usuario) => usuario.rol === "ADMIN" ? "Administrador" : "Cajero";

export function Usuarios({ actualizarSesion }: { actualizarSesion: () => void }) {
  const [revision, revisar] = useState(0);
  const [editor, abrir] = useState<"nuevo" | Usuario>();
  const [mensaje, anunciar] = useState("");
  const usuarios = useDatos<Usuario[]>(ruta, revision);
  const filtro = useFiltro(usuarios.datos ?? [], (u) => `${u.nombre} ${u.usuario ?? u.correo ?? ""} ${nombreRol(u)}`);
  const usuario = typeof editor === "object" ? editor : undefined;
  const [metodo, elegir] = useState<"local" | "google">("local");
  const [temporal, mostrar] = useState<{ usuario: string; clave: string }>();
  const [error, fallar] = useState("");
  return <>
    <Titulo titulo="Usuarios"
      acciones={<button className="boton primario" type="button" onClick={() => { fallar(""); elegir("local"); abrir("nuevo"); }}><Icon nombre="mas" /> Nueva cuenta</button>} />
    <p className="solo-lector" role="status">{mensaje}</p>
    <section className="panel" aria-label="Cuentas">
      <div className="filtros"><Buscar valor={filtro.busqueda} cambiar={filtro.buscar} placeholder="Nombre, usuario, correo o rol" /></div>
      {usuarios.datos === undefined ? <Cargando error={usuarios.error} /> : <>
        <Tabla etiqueta="Cuentas" filas={filtro.filas} id={(u) => u.id} columnas={[
          { nombre: "Usuario", orden: (u) => u.nombre, ver: (u) => <><strong>{u.nombre}</strong><small>{u.usuario ?? u.correo}</small></> },
          { nombre: "Rol", orden: nombreRol, ver: nombreRol },
          { nombre: "Estado", ver: (u) => <Estado activo={u.activo} /> },
          { nombre: "Acción", ver: (u) => <button className="boton" type="button" aria-label={`Editar a ${u.nombre}`} onClick={() => { abrir(u); }}>Editar</button> },
        ]} /><Paginar pagina={filtro.pagina} hayMas={filtro.hayMas} cambiar={filtro.ir} />
      </>}
    </section>
    {editor !== undefined && <Dialogo titulo={usuario === undefined ? "Nueva cuenta" : "Editar usuario"} cerrar={() => { abrir(undefined); }}>
      <Formulario texto={usuario === undefined ? "Crear cuenta" : "Guardar usuario"} cancelar={() => { abrir(undefined); }} guardar={async (datos) => {
        const campos = { nombre: campo(datos, "nombre"), rol: campo(datos, "rol") };
        if (usuario === undefined && metodo === "local") {
          const creado = await api<{ usuario: Usuario; claveTemporal: string }>(ruta, "POST", { ...campos, usuario: campo(datos, "usuario") });
          mostrar({ usuario: creado.usuario.usuario ?? "", clave: creado.claveTemporal });
        } else if (usuario === undefined) await api(ruta, "POST", { ...campos, correo: campo(datos, "correo") });
        else await api(`${ruta}/${usuario.id}`, "PATCH", { ...campos, activo: campo(datos, "estado") === "true" });
        abrir(undefined); revisar((n) => n + 1); anunciar("Usuario guardado."); actualizarSesion();
      }}>
        <Campo nombre="Nombre"><input name="nombre" defaultValue={usuario?.nombre} maxLength={120} required /></Campo>
        {usuario === undefined && <Campo nombre="Cómo va a ingresar"><select value={metodo}
          onChange={(e) => { elegir(e.target.value === "google" ? "google" : "local"); }}>
          <option value="local">Usuario y contraseña</option><option value="google">Cuenta de Google</option>
        </select></Campo>}
        {usuario === undefined && metodo === "local" && <Campo nombre="Usuario (letras sin tilde, números, punto o guion)">
          <input name="usuario" autoCapitalize="none" spellCheck={false} autoComplete="off" pattern="[A-Za-z0-9._\-]{3,30}" maxLength={30} required /></Campo>}
        {usuario === undefined && metodo === "google" && <Campo nombre="Correo de Google"><input type="email" name="correo" required /></Campo>}
        {usuario !== undefined && <Campo nombre={usuario.usuario === null ? "Correo de Google" : "Usuario"}>
          <input value={usuario.usuario ?? usuario.correo ?? ""} readOnly /></Campo>}
        <Campo nombre="Rol"><select name="rol" defaultValue={usuario?.rol ?? "CAJERO"}>
          <option value="CAJERO">Cajero</option><option value="ADMIN">Administrador</option>
        </select></Campo>
        {usuario !== undefined && <Campo nombre="Estado"><select name="estado" defaultValue={String(usuario.activo)}>
          <option value="true">Activo</option><option value="false">Inactivo</option>
        </select></Campo>}
      </Formulario>
      {usuario !== undefined && usuario.usuario !== null && <div className="variantes">
        <p>Si olvidó su contraseña, genera una temporal. Se cerrarán sus sesiones.</p>
        {error !== "" && <p className="aviso error" role="alert">{error}</p>}
        <button type="button" className="boton" onClick={() => {
          fallar("");
          void api<{ claveTemporal: string }>(`${ruta}/${usuario.id}/clave`, "POST").then(
            ({ claveTemporal }) => { abrir(undefined); mostrar({ usuario: usuario.usuario ?? "", clave: claveTemporal }); },
            (e: unknown) => { fallar(mensajeError(e)); },
          );
        }}>Restablecer contraseña</button>
      </div>}
    </Dialogo>}
    {temporal !== undefined && <Dialogo titulo="Contraseña temporal" cerrar={() => { mostrar(undefined); }}>
      <p>Entrégasela a la persona. Solo se muestra ahora y deberá cambiarla al ingresar.</p>
      <dl className="caja-cifras"><div><dt>Usuario</dt><dd>{temporal.usuario}</dd></div><div><dt>Contraseña</dt><dd className="temporal">{temporal.clave}</dd></div></dl>
      <button type="button" className="boton primario" onClick={() => { mostrar(undefined); }}>Ya la anoté</button>
    </Dialogo>}
  </>;
}
