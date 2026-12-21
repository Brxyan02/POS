CREATE TABLE categorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre citext NOT NULL UNIQUE CHECK (btrim(nombre) <> '')
);

CREATE TABLE productos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria_id uuid NOT NULL REFERENCES categorias (id),
  nombre text NOT NULL CHECK (btrim(nombre) <> ''),
  marca text NOT NULL CHECK (btrim(marca) <> ''),
  descripcion text NOT NULL,
  imagen text,
  activo boolean NOT NULL DEFAULT true
);

CREATE INDEX productos_categoria_idx ON productos (categoria_id);

CREATE SEQUENCE variantes_correlativo MAXVALUE 9999999999 NO CYCLE;

CREATE TABLE variantes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  producto_id uuid NOT NULL REFERENCES productos (id),
  sku text NOT NULL UNIQUE,
  codigo_barras text NOT NULL UNIQUE CHECK (codigo_barras ~ '^[0-9]{13}$'),
  atributos jsonb NOT NULL CHECK (jsonb_typeof(atributos) = 'object'),
  precio_centimos integer NOT NULL CHECK (precio_centimos > 0),
  activo boolean NOT NULL DEFAULT true
);

CREATE INDEX variantes_producto_idx ON variantes (producto_id, id);
