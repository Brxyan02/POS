export { crearServicioClientes, type ServicioClientes } from "./aplicacion/clientes.ts";
export { type ConsultarDni } from "./aplicacion/consultaDni.ts";
export { type Cliente } from "./dominio/cliente.ts";
export { consultarDniFalso, consultarDniNoDisponible, crearConsultaReniecHttp } from "./infraestructura/reniec.ts";
export { registrarReintentosClientes } from "./infraestructura/reintentos.ts";
