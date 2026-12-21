export interface ConsultaPagina {
  q: string;
  pagina: number;
  limite: number;
}

export interface ConsultaCatalogo extends ConsultaPagina {
  incluirInactivos: boolean;
}

export function paginar<T>(filas: T[], { pagina, limite }: ConsultaPagina) {
  return { datos: filas.slice(0, limite), pagina, limite, hayMas: filas.length > limite };
}
