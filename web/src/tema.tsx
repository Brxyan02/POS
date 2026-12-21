import { useState } from "react";
import { Icon } from "./ui.tsx";

const CLAVE = "baratazo:tema";

function temaInicial(): "claro" | "oscuro" {
  const guardado = localStorage.getItem(CLAVE);
  if (guardado === "claro" || guardado === "oscuro") return guardado;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
}

export function aplicarTemaInicial() {
  document.documentElement.dataset.tema = temaInicial();
}

export function BotonTema() {
  const [tema, cambiar] = useState(temaInicial);
  const siguiente = tema === "oscuro" ? "claro" : "oscuro";
  return <button type="button" className="boton-tema" role="switch" aria-checked={tema === "oscuro"} aria-label="Modo oscuro"
    onClick={() => {
      localStorage.setItem(CLAVE, siguiente);
      document.documentElement.dataset.tema = siguiente;
      cambiar(siguiente);
    }}>
    <Icon nombre={tema === "oscuro" ? "luna" : "sol"} />
    <span>Modo oscuro</span>
    <span className="interruptor" aria-hidden="true" />
  </button>;
}
