CREATE TABLE usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  correo citext NOT NULL UNIQUE,
  nombre text NOT NULL,
  rol text NOT NULL CHECK (rol IN ('ADMIN', 'CAJERO')),
  activo boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sesiones (
  token_hash text PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios (id),
  modo text NOT NULL CHECK (modo IN ('CAJA', 'ADMIN')),
  creada_en timestamptz NOT NULL,
  ultima_actividad_en timestamptz NOT NULL
);

CREATE INDEX sesiones_usuario_idx ON sesiones (usuario_id);

CREATE TABLE eventos_auditoria (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios (id),
  accion text NOT NULL,
  entidad text NOT NULL,
  entidad_id text NOT NULL,
  anterior jsonb,
  nuevo jsonb,
  ocurrido_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX eventos_auditoria_usuario_idx ON eventos_auditoria (usuario_id, ocurrido_en);
CREATE INDEX eventos_auditoria_entidad_idx ON eventos_auditoria (entidad, entidad_id);

CREATE FUNCTION rechazar_cambio_auditoria() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit events are append only';
END;
$$;

CREATE TRIGGER eventos_auditoria_solo_insercion
  BEFORE UPDATE OR DELETE ON eventos_auditoria
  FOR EACH ROW EXECUTE FUNCTION rechazar_cambio_auditoria();

CREATE TRIGGER eventos_auditoria_sin_truncado
  BEFORE TRUNCATE ON eventos_auditoria
  FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_auditoria();
