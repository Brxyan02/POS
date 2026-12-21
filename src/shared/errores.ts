export type CodigoError = "NO_AUTENTICADO" | "PROHIBIDO" | "NO_ENCONTRADO" | "CONFLICTO" | "INVALIDO";

export class ErrorDominio extends Error {
  readonly codigo: CodigoError;

  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.name = "ErrorDominio";
    this.codigo = codigo;
  }
}
