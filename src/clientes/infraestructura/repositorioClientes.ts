import type { Consultable } from "../../shared/base-datos/consultable.ts";
import type { Cliente } from "../dominio/cliente.ts";

const COLUMNAS = `dni, nombres, apellidos, estado, ultima_consulta_en AS "ultimaConsultaEn",
                  dni_no_reconocido AS "dniNoReconocido"`;
type ClienteGuardado = Cliente & { dniNoReconocido: boolean };

export async function buscar(db: Consultable, dni: string): Promise<ClienteGuardado | undefined> {
  const { rows } = await db.query<ClienteGuardado>(`SELECT ${COLUMNAS} FROM clientes WHERE dni = $1`, [dni]);
  return rows[0];
}

export async function guardarConsulta(db: Consultable, cliente: ClienteGuardado): Promise<ClienteGuardado> {
  const { rows } = await db.query<ClienteGuardado>(
    `INSERT INTO clientes (dni, nombres, apellidos, estado, ultima_consulta_en, dni_no_reconocido)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (dni) DO UPDATE
     SET nombres = EXCLUDED.nombres, apellidos = EXCLUDED.apellidos,
         estado = EXCLUDED.estado,
         ultima_consulta_en = greatest(clientes.ultima_consulta_en, EXCLUDED.ultima_consulta_en),
         dni_no_reconocido = EXCLUDED.dni_no_reconocido
     WHERE clientes.estado = 'PENDIENTE'
       AND EXCLUDED.ultima_consulta_en IS NOT NULL
       AND (EXCLUDED.estado = 'VERIFICADO' OR clientes.ultima_consulta_en IS NULL
            OR EXCLUDED.ultima_consulta_en >= clientes.ultima_consulta_en)
     RETURNING ${COLUMNAS}`,
    [cliente.dni, cliente.nombres, cliente.apellidos, cliente.estado, cliente.ultimaConsultaEn, cliente.dniNoReconocido],
  );
  const guardado = rows[0] ?? await buscar(db, cliente.dni);
  if (guardado === undefined) throw new Error("No se pudo guardar el cliente");
  return guardado;
}

export async function listarPendientes(
  db: Consultable,
  { desde, desdeNoReconocidos, limite }: { desde: Date; desdeNoReconocidos: Date; limite: number },
): Promise<{ dni: string }[]> {
  const { rows } = await db.query<{ dni: string }>(
    `SELECT dni FROM clientes WHERE estado = 'PENDIENTE'
       AND (ultima_consulta_en IS NULL
         OR ultima_consulta_en <= CASE WHEN dni_no_reconocido THEN $2::timestamptz ELSE $1::timestamptz END)
     ORDER BY ultima_consulta_en NULLS FIRST, dni LIMIT $3`,
    [desde, desdeNoReconocidos, limite],
  );
  return rows;
}
