import { useRef, useState } from "react";
import { mensajeError, subirImagen } from "./api.ts";

const LADO = 600;

async function reducir(archivo: File): Promise<Blob> {
  const original = await createImageBitmap(archivo).catch(() => {
    throw new Error("No pudimos leer esa imagen. Usa un archivo JPG, PNG o WebP.");
  });
  const escala = Math.min(1, LADO / Math.max(original.width, original.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(original.width * escala));
  lienzo.height = Math.max(1, Math.round(original.height * escala));
  const dibujo = lienzo.getContext("2d");
  if (dibujo === null) throw new Error("Este navegador no puede preparar la imagen.");
  dibujo.fillStyle = "#fff";
  dibujo.fillRect(0, 0, lienzo.width, lienzo.height);
  dibujo.drawImage(original, 0, 0, lienzo.width, lienzo.height);
  original.close();
  return new Promise((resolver, rechazar) => {
    lienzo.toBlob((salida) => { if (salida === null) rechazar(new Error("No se pudo preparar la imagen.")); else resolver(salida); }, "image/jpeg", .86);
  });
}

export function SubirFoto({ nombre, texto, inicial }: { nombre: string; texto: string; inicial?: string | null | undefined }) {
  const [ruta, cambiar] = useState(inicial ?? "");
  const [estado, anunciar] = useState("");
  const turno = useRef(0);
  const archivos = useRef<HTMLInputElement>(null);
  async function elegir(entrada: HTMLInputElement) {
    const archivo = entrada.files?.[0];
    if (archivo === undefined) return;
    const propio = ++turno.current;
    entrada.setCustomValidity("Espera a que termine de subir la foto.");
    anunciar("Subiendo foto…");
    try {
      const subida = await subirImagen(await reducir(archivo));
      if (propio !== turno.current) return;
      cambiar(subida);
      anunciar("Foto lista. Guarda para aplicarla.");
    } catch (e) {
      if (propio !== turno.current) return;
      anunciar(mensajeError(e));
    }
    entrada.setCustomValidity("");
    entrada.value = "";
  }
  function quitar() {
    turno.current += 1;
    const entrada = archivos.current;
    if (entrada !== null) {
      entrada.setCustomValidity("");
      entrada.value = "";
    }
    cambiar("");
    anunciar("Foto quitada. Guarda para aplicarlo.");
  }
  return <div className="subir-foto">
    <input type="hidden" name={nombre} value={ruta} />
    {ruta === "" ? <span className="foto" aria-hidden="true" /> : <span className="foto"><img src={ruta} alt="Vista previa" /></span>}
    <div>
      <label className="campo"><span>{texto}</span>
        <input ref={archivos} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { void elegir(e.target); }} /></label>
      {ruta !== "" && <button type="button" className="boton" onClick={quitar}>Quitar foto</button>}
      <p className="ayuda" role="status">{estado}</p>
    </div>
  </div>;
}
