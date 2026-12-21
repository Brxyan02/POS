import { api } from "./api.ts";
import { Campo, Formulario, literal } from "./ui.tsx";

export function CambiarClave({ usuario, texto, guardada }: { usuario: string; texto: string; guardada: () => void }) {
  return <Formulario texto={texto} guardar={async (datos) => {
    const nueva = literal(datos, "nueva");
    if (nueva !== literal(datos, "repetida")) throw new Error("Las contraseñas nuevas no coinciden.");
    await api("/api/sesion/clave", "PUT", { actual: literal(datos, "actual"), nueva });
    guardada();
  }}>
    <input type="text" autoComplete="username" value={usuario} readOnly hidden />
    <Campo nombre="Contraseña actual"><input type="password" name="actual" autoComplete="current-password" maxLength={128} required /></Campo>
    <Campo nombre="Contraseña nueva (mínimo 10 caracteres)">
      <input type="password" name="nueva" autoComplete="new-password" minLength={10} maxLength={128} required /></Campo>
    <Campo nombre="Repite la contraseña nueva">
      <input type="password" name="repetida" autoComplete="new-password" minLength={10} maxLength={128} required /></Campo>
  </Formulario>;
}
