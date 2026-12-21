CREATE TABLE clientes (
  dni text PRIMARY KEY CHECK (length(dni) = 8 AND dni !~ '[^0-9]'),
  nombres text,
  apellidos text,
  estado text NOT NULL CHECK (estado IN ('VERIFICADO', 'PENDIENTE')),
  ultima_consulta_en timestamptz,
  dni_no_reconocido boolean NOT NULL DEFAULT false,
  CHECK (NOT dni_no_reconocido OR (estado = 'PENDIENTE' AND ultima_consulta_en IS NOT NULL)),
  CHECK (
    (estado = 'PENDIENTE' AND nombres IS NULL AND apellidos IS NULL)
    OR (
      estado = 'VERIFICADO'
      AND nombres IS NOT NULL AND nombres ~ '[^[:space:]]'
      AND apellidos IS NOT NULL AND apellidos ~ '[^[:space:]]'
      AND ultima_consulta_en IS NOT NULL
    )
  )
);

CREATE INDEX clientes_pendientes_idx ON clientes (ultima_consulta_en NULLS FIRST, dni)
  WHERE estado = 'PENDIENTE';
