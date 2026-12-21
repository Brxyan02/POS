ALTER TABLE usuarios
  ALTER COLUMN correo DROP NOT NULL,
  ADD COLUMN usuario citext UNIQUE CHECK (usuario::text ~ '^[a-z0-9._-]{3,30}$'),
  ADD COLUMN clave_hash text,
  ADD COLUMN debe_cambiar_clave boolean NOT NULL DEFAULT false,
  ADD COLUMN intentos_fallidos integer NOT NULL DEFAULT 0,
  ADD COLUMN bloqueado_hasta timestamptz,
  ADD CONSTRAINT usuarios_un_metodo CHECK (
    (correo IS NOT NULL AND usuario IS NULL AND clave_hash IS NULL)
    OR (correo IS NULL AND usuario IS NOT NULL AND clave_hash IS NOT NULL)
  );
