CREATE TABLE reglas_descuento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  objetivo text NOT NULL CHECK (objetivo IN ('ITEM', 'VENTA')),
  variante_id uuid CONSTRAINT reglas_descuento_variante_fk REFERENCES variantes (id),
  audiencia text NOT NULL CHECK (audiencia IN ('TODOS', 'CLIENTE')),
  dni text CHECK (dni ~ '^[0-9]{8}$' AND length(dni) = 8),
  tipo text NOT NULL CHECK (tipo IN ('PORCENTAJE', 'MONTO')),
  valor integer NOT NULL CHECK (valor > 0 AND (tipo <> 'PORCENTAJE' OR valor <= 100)),
  desde timestamptz,
  hasta timestamptz,
  activa boolean NOT NULL DEFAULT true,
  CHECK ((objetivo = 'ITEM') = (variante_id IS NOT NULL)),
  CHECK ((audiencia = 'CLIENTE') = (dni IS NOT NULL)),
  CHECK (desde <= hasta)
);

CREATE INDEX reglas_descuento_variante_idx ON reglas_descuento (variante_id);
