ALTER TABLE usuarios DROP CONSTRAINT usuarios_un_metodo;

DELETE FROM sesiones WHERE usuario_id IN (SELECT id FROM usuarios WHERE correo IS NULL);

UPDATE usuarios SET correo = usuario::text || '@local.invalid', activo = false WHERE correo IS NULL;

ALTER TABLE usuarios
  DROP COLUMN usuario,
  DROP COLUMN clave_hash,
  DROP COLUMN debe_cambiar_clave,
  DROP COLUMN intentos_fallidos,
  DROP COLUMN bloqueado_hasta,
  ALTER COLUMN correo SET NOT NULL;
