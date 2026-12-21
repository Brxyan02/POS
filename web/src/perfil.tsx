import { useState } from "react";
import type { Sesion } from "./api.ts";
import { CambiarClave } from "./clave.tsx";
import { Icon, Titulo } from "./ui.tsx";

export function Perfil({ sesion, ocupado, cerrarSesion }: { sesion: Sesion; ocupado: boolean; cerrarSesion: () => void }) {
  const { nombre, correo, usuario, rol } = sesion.usuario;
  const [cambios, contar] = useState(0);
  return <>
    <Titulo titulo="Perfil" />
    <section className="panel perfil" aria-label="Mis datos">
      <dl>
        <div><dt>Nombre</dt><dd>{nombre}</dd></div>
        <div><dt>{usuario === null ? "Correo" : "Usuario"}</dt><dd>{usuario ?? correo}</dd></div>
        <div><dt>Rol</dt><dd>{rol === "ADMIN" ? "Administrador" : "Cajero"}</dd></div>
      </dl>
      <button type="button" className="boton" disabled={ocupado} onClick={cerrarSesion}><Icon nombre="salir" /> Cerrar sesión</button>
    </section>
    {usuario !== null && <section className="panel apertura" aria-labelledby="cambiar-clave">
      <h2 id="cambiar-clave">Cambiar contraseña</h2>
      {cambios > 0 && <p className="aviso" role="status">Contraseña cambiada.</p>}
      <CambiarClave key={cambios} usuario={usuario} texto="Cambiar contraseña" guardada={() => { contar((n) => n + 1); }} />
    </section>}
  </>;
}
