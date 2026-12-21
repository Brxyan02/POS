CREATE TABLE sesiones_caja (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id),
  estado text NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA', 'CERRADA')),
  monto_inicial bigint NOT NULL CHECK (monto_inicial BETWEEN 0 AND 9007199254740991),
  abierta_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  cerrada_en timestamptz,
  efectivo_contado bigint CHECK (efectivo_contado BETWEEN 0 AND 9007199254740991),
  efectivo_esperado bigint NOT NULL CHECK (efectivo_esperado BETWEEN 0 AND 9007199254740991),
  total_tarjeta bigint NOT NULL DEFAULT 0 CHECK (total_tarjeta BETWEEN 0 AND 9007199254740991),
  total_yape bigint NOT NULL DEFAULT 0 CHECK (total_yape BETWEEN 0 AND 9007199254740991),
  diferencia bigint GENERATED ALWAYS AS (efectivo_contado - efectivo_esperado) STORED,
  CHECK (
    (estado = 'ABIERTA' AND cerrada_en IS NULL AND efectivo_contado IS NULL)
    OR (estado = 'CERRADA' AND cerrada_en IS NOT NULL AND efectivo_contado IS NOT NULL)
  )
);

CREATE UNIQUE INDEX sesiones_caja_una_abierta_idx ON sesiones_caja (usuario_id) WHERE estado = 'ABIERTA';
CREATE INDEX sesiones_caja_usuario_historial_idx ON sesiones_caja (usuario_id, abierta_en DESC, id DESC);

CREATE TABLE pagos_venta_caja (
  venta_id uuid PRIMARY KEY,
  sesion_caja_id uuid NOT NULL REFERENCES sesiones_caja (id),
  efectivo bigint NOT NULL CHECK (efectivo BETWEEN 0 AND 9007199254740991),
  tarjeta bigint NOT NULL CHECK (tarjeta BETWEEN 0 AND 9007199254740991),
  yape bigint NOT NULL CHECK (yape BETWEEN 0 AND 9007199254740991)
);

CREATE INDEX pagos_venta_caja_sesion_idx ON pagos_venta_caja (sesion_caja_id);

CREATE TABLE movimientos_caja (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sesion_caja_id uuid NOT NULL REFERENCES sesiones_caja (id),
  tipo text NOT NULL CHECK (tipo IN ('INGRESO', 'EGRESO')),
  monto bigint NOT NULL CHECK (monto BETWEEN 1 AND 9007199254740991),
  motivo text NOT NULL CHECK (char_length(btrim(motivo)) BETWEEN 1 AND 240),
  ocurrido_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  venta_id uuid UNIQUE REFERENCES pagos_venta_caja (venta_id),
  CHECK (venta_id IS NULL OR tipo = 'EGRESO')
);

CREATE INDEX movimientos_caja_sesion_idx ON movimientos_caja (sesion_caja_id, ocurrido_en, id);

CREATE FUNCTION aplicar_pago_caja() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE sesiones_caja
     SET efectivo_esperado = efectivo_esperado + NEW.efectivo,
         total_tarjeta = total_tarjeta + NEW.tarjeta,
         total_yape = total_yape + NEW.yape
   WHERE id = NEW.sesion_caja_id AND estado = 'ABIERTA';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La sesión de caja está cerrada';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION aplicar_movimiento_caja() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE sesiones_caja
     SET efectivo_esperado = efectivo_esperado + CASE WHEN NEW.tipo = 'INGRESO' THEN NEW.monto ELSE -NEW.monto END
   WHERE id = NEW.sesion_caja_id AND estado = 'ABIERTA';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La sesión de caja está cerrada';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION rechazar_cambio_caja() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El registro de caja no puede modificarse';
END;
$$;

CREATE TRIGGER pagos_venta_caja_aplicar
  AFTER INSERT ON pagos_venta_caja FOR EACH ROW EXECUTE FUNCTION aplicar_pago_caja();

CREATE TRIGGER movimientos_caja_aplicar
  AFTER INSERT ON movimientos_caja FOR EACH ROW EXECUTE FUNCTION aplicar_movimiento_caja();

CREATE TRIGGER sesiones_caja_cerradas_inmutables
  BEFORE UPDATE OR DELETE ON sesiones_caja FOR EACH ROW WHEN (OLD.estado = 'CERRADA')
  EXECUTE FUNCTION rechazar_cambio_caja();

CREATE TRIGGER pagos_venta_caja_solo_insercion
  BEFORE UPDATE OR DELETE ON pagos_venta_caja FOR EACH ROW EXECUTE FUNCTION rechazar_cambio_caja();

CREATE TRIGGER movimientos_caja_solo_insercion
  BEFORE UPDATE OR DELETE ON movimientos_caja FOR EACH ROW EXECUTE FUNCTION rechazar_cambio_caja();

CREATE TRIGGER sesiones_caja_sin_truncado
  BEFORE TRUNCATE ON sesiones_caja FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_caja();

CREATE TRIGGER movimientos_caja_sin_truncado
  BEFORE TRUNCATE ON movimientos_caja FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_caja();

CREATE TRIGGER pagos_venta_caja_sin_truncado
  BEFORE TRUNCATE ON pagos_venta_caja FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_caja();
