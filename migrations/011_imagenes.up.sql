CREATE TABLE imagenes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
  contenido bytea NOT NULL CHECK (octet_length(contenido) BETWEEN 1 AND 524288),
  creada_en timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE variantes ADD COLUMN imagen text;
