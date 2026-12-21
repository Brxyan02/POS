export { crearServicioClientes, type ServicioClientes } from "./aplicacion/clientes.ts";
export { type ConsultarDni } from "./aplicacion/consultaDni.ts";
export { validarDni, type Cliente } from "./dominio/cliente.ts";
export { buscar as buscarCliente } from "./infraestructura/repositorioClientes.ts";
export { consultarDniFalso, consultarDniNoDisponible, crearConsultaReniecHttp } from "./infraestructura/reniec.ts";
export { registrarReintentosClientes } from "./infraestructura/reintentos.ts";
