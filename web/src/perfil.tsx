import type { Sesion } from "./api.ts";
import { Icon, Titulo } from "./ui.tsx";

export function Perfil({ sesion, ocupado, cerrarSesion }: { sesion: Sesion; ocupado: boolean; cerrarSesion: () => void }) {
  const { nombre, correo, rol } = sesion.usuario;
  return <>
    <Titulo codigo="Cuenta" titulo="Perfil" detalle="Los datos con los que ingresaste." />
    <section className="panel perfil" aria-label="Mis datos">
      <dl>
        <div><dt>Nombre</dt><dd>{nombre}</dd></div>
        <div><dt>Correo</dt><dd>{correo}</dd></div>
        <div><dt>Rol</dt><dd>{rol === "ADMIN" ? "Administrador" : "Cajero"}</dd></div>
      </dl>
      <button type="button" className="boton" disabled={ocupado} onClick={cerrarSesion}><Icon nombre="salir" /> Cerrar sesión</button>
    </section>
  </>;
}
