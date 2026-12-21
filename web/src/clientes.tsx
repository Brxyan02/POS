import { useState } from "react";
import { useDatos, type Comprobante, type Pagina, type ResumenVenta } from "./api.ts";
import { HistorialVentas } from "./historial.tsx";
import { Campo, Titulo } from "./ui.tsx";

function Identidad({ dni }: { dni: string }) {
  const ventas = useDatos<Pagina<ResumenVenta>>(`/api/ventas?limite=1&dni=${dni}`);
  const primera = ventas.datos?.datos[0];
  if (primera === undefined) return ventas.datos === undefined ? null : <p className="aviso">No hay compras con el DNI {dni}.</p>;
  return <Nombre id={primera.id} />;
}

function Nombre({ id }: { id: string }) {
  const venta = useDatos<Comprobante>(`/api/ventas/${id}`);
  if (venta.datos === undefined) return null;
  const { dni, nombres, apellidos } = venta.datos.cliente;
  return <h2 className="cliente">{[nombres, apellidos].filter(Boolean).join(" ") || "Nombre pendiente"} · DNI {dni}</h2>;
}

export function Clientes({ puedeAnular }: { puedeAnular: boolean }) {
  const [dni, buscar] = useState<string>();
  return <>
    <Titulo codigo="Administración / Clientes" titulo="Clientes" detalle="Consulta las compras de un cliente por su DNI." />
    <form className="panel filtros" onSubmit={(e) => {
      e.preventDefault();
      const valor = new FormData(e.currentTarget).get("dni");
      if (typeof valor === "string") buscar(valor);
    }}>
      <Campo nombre="DNI"><input name="dni" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} required autoComplete="off" /></Campo>
      <button type="submit" className="boton primario">Ver compras</button>
    </form>
    {dni !== undefined && <div key={dni}><Identidad dni={dni} /><HistorialVentas dni={dni} puedeAnular={puedeAnular} /></div>}
  </>;
}
