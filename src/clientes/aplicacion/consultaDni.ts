export type ResultadoConsultaDni =
  | { tipo: "ENCONTRADO"; nombres: string; apellidos: string }
  | { tipo: "NO_ENCONTRADO" }
  | { tipo: "NO_DISPONIBLE" };

export type ConsultarDni = (dni: string) => Promise<ResultadoConsultaDni>;
