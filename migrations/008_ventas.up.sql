CREATE TABLE correlativos_venta (
  serie text PRIMARY KEY CHECK (serie = 'I001'),
  ultimo bigint NOT NULL CHECK (ultimo BETWEEN 1 AND 9007199254740991)
);

CREATE TABLE ventas (
  id uuid PRIMARY KEY,
  serie text NOT NULL REFERENCES correlativos_venta (serie),
  correlativo bigint NOT NULL CHECK (correlativo BETWEEN 1 AND 9007199254740991),
  estado text NOT NULL DEFAULT 'COMPLETADA' CHECK (estado IN ('COMPLETADA', 'ANULADA')),
  dni text NOT NULL REFERENCES clientes (dni),
  vendedor_id uuid NOT NULL REFERENCES usuarios (id),
  sesion_caja_id uuid NOT NULL REFERENCES sesiones_caja (id),
  solicitud_id uuid,
  ocurrida_en timestamptz NOT NULL,
  total_centimos bigint NOT NULL CHECK (total_centimos BETWEEN 0 AND 9007199254740991),
  base_imponible_centimos bigint GENERATED ALWAYS AS ((total_centimos * 100 + 59) / 118) STORED,
  igv_centimos bigint GENERATED ALWAYS AS (total_centimos - (total_centimos * 100 + 59) / 118) STORED,
  regla_id uuid REFERENCES reglas_descuento (id),
  regla_tipo text,
  regla_valor integer,
  descuento_venta_centimos bigint NOT NULL DEFAULT 0 CHECK (descuento_venta_centimos BETWEEN 0 AND 9007199254740991),
  creada_xid xid8 NOT NULL,
  UNIQUE (serie, correlativo),
  UNIQUE (vendedor_id, solicitud_id),
  CHECK (
    (regla_id IS NULL AND regla_tipo IS NULL AND regla_valor IS NULL AND descuento_venta_centimos = 0)
    OR (regla_id IS NOT NULL AND regla_tipo IS NOT NULL AND regla_valor IS NOT NULL AND descuento_venta_centimos > 0
      AND ((regla_tipo = 'MONTO' AND regla_valor > 0) OR (regla_tipo = 'PORCENTAJE' AND regla_valor BETWEEN 1 AND 100)))
  )
);

CREATE INDEX ventas_vendedor_correlativo_idx ON ventas (vendedor_id, correlativo DESC);
CREATE INDEX ventas_dni_correlativo_idx ON ventas (dni, correlativo DESC);
CREATE INDEX ventas_fecha_idx ON ventas (ocurrida_en);

CREATE TABLE lineas_venta (
  venta_id uuid NOT NULL REFERENCES ventas (id),
  orden integer NOT NULL CHECK (orden > 0),
  variante_id uuid NOT NULL REFERENCES variantes (id),
  nombre text NOT NULL,
  sku text NOT NULL,
  cantidad integer NOT NULL CHECK (cantidad > 0),
  precio_unitario_centimos integer NOT NULL CHECK (precio_unitario_centimos >= 0),
  regla_id uuid REFERENCES reglas_descuento (id),
  regla_tipo text,
  regla_valor integer,
  descuento_centimos bigint NOT NULL DEFAULT 0 CHECK (descuento_centimos BETWEEN 0 AND 9007199254740991),
  importe_centimos bigint GENERATED ALWAYS AS (cantidad::bigint * precio_unitario_centimos - descuento_centimos) STORED,
  PRIMARY KEY (venta_id, orden),
  UNIQUE (venta_id, variante_id),
  CHECK (importe_centimos BETWEEN 0 AND 9007199254740991),
  CHECK (
    (regla_id IS NULL AND regla_tipo IS NULL AND regla_valor IS NULL AND descuento_centimos = 0)
    OR (regla_id IS NOT NULL AND regla_tipo IS NOT NULL AND regla_valor IS NOT NULL AND descuento_centimos > 0
      AND ((regla_tipo = 'MONTO' AND regla_valor > 0) OR (regla_tipo = 'PORCENTAJE' AND regla_valor BETWEEN 1 AND 100)))
  )
);

CREATE TABLE pagos_venta (
  venta_id uuid NOT NULL REFERENCES ventas (id),
  orden integer NOT NULL CHECK (orden > 0),
  metodo text NOT NULL CHECK (metodo IN ('EFECTIVO', 'TARJETA', 'YAPE')),
  monto bigint NOT NULL CHECK (monto BETWEEN 0 AND 9007199254740991),
  recibido bigint,
  vuelto bigint GENERATED ALWAYS AS (recibido - monto) STORED,
  PRIMARY KEY (venta_id, orden),
  CHECK (
    (metodo = 'EFECTIVO' AND recibido IS NOT NULL AND recibido BETWEEN monto AND 9007199254740991)
    OR (metodo <> 'EFECTIVO' AND recibido IS NULL AND monto > 0)
  )
);

CREATE TABLE anulaciones_venta (
  venta_id uuid PRIMARY KEY REFERENCES ventas (id),
  usuario_id uuid NOT NULL REFERENCES usuarios (id),
  sesion_caja_id uuid NOT NULL REFERENCES sesiones_caja (id),
  motivo text NOT NULL CHECK (char_length(btrim(motivo)) BETWEEN 1 AND 240),
  ocurrida_en timestamptz NOT NULL
);

CREATE FUNCTION rechazar_cambio_venta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El registro de venta no puede modificarse';
END;
$$;

CREATE FUNCTION proteger_estado_venta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.estado = 'COMPLETADA' THEN
    NEW.serie := 'I001';
    INSERT INTO correlativos_venta AS c (serie, ultimo) VALUES (NEW.serie, 1)
      ON CONFLICT (serie) DO UPDATE SET ultimo = c.ultimo + 1
      RETURNING ultimo INTO NEW.correlativo;
    NEW.creada_xid := pg_current_xact_id();
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.estado = 'COMPLETADA' AND NEW.estado = 'ANULADA'
     AND (NEW.id, NEW.serie, NEW.correlativo, NEW.dni, NEW.vendedor_id, NEW.sesion_caja_id, NEW.solicitud_id,
          NEW.ocurrida_en, NEW.total_centimos, NEW.regla_id, NEW.regla_tipo, NEW.regla_valor, NEW.descuento_venta_centimos,
          NEW.creada_xid)
       IS NOT DISTINCT FROM
         (OLD.id, OLD.serie, OLD.correlativo, OLD.dni, OLD.vendedor_id, OLD.sesion_caja_id, OLD.solicitud_id,
          OLD.ocurrida_en, OLD.total_centimos, OLD.regla_id, OLD.regla_tipo, OLD.regla_valor, OLD.descuento_venta_centimos,
          OLD.creada_xid)
     AND EXISTS (SELECT 1 FROM anulaciones_venta WHERE venta_id = OLD.id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'El registro de venta no puede modificarse';
END;
$$;

CREATE FUNCTION proteger_detalle_venta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ventas WHERE id = NEW.venta_id AND creada_xid = pg_current_xact_id()) THEN
    RAISE EXCEPTION 'El registro de venta no puede modificarse';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION proteger_correlativo_venta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() = 2 AND
     ((TG_OP = 'INSERT' AND NEW.ultimo = 1) OR (TG_OP = 'UPDATE' AND NEW.ultimo = OLD.ultimo + 1)) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'El registro de venta no puede modificarse';
END;
$$;

CREATE FUNCTION validar_correlativo_venta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ventas WHERE serie = NEW.serie AND correlativo = NEW.ultimo) THEN
    RAISE EXCEPTION 'El correlativo debe corresponder a una venta';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION validar_totales_venta() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  venta ventas%ROWTYPE;
  total_lineas numeric;
  total_pagos numeric;
  cantidad_pagos bigint;
  pagos_sin_monto bigint;
  descuento_items boolean;
BEGIN
  IF TG_TABLE_NAME = 'ventas' THEN
    venta := NEW;
  ELSE
    SELECT * INTO STRICT venta FROM ventas WHERE id = NEW.venta_id;
  END IF;
  SELECT sum(importe_centimos), bool_or(descuento_centimos > 0)
    INTO total_lineas, descuento_items FROM lineas_venta WHERE venta_id = venta.id;
  SELECT sum(monto), count(*), count(*) FILTER (WHERE monto = 0)
    INTO total_pagos, cantidad_pagos, pagos_sin_monto FROM pagos_venta WHERE venta_id = venta.id;
  IF venta.total_centimos IS DISTINCT FROM total_lineas - venta.descuento_venta_centimos
     OR venta.total_centimos IS DISTINCT FROM total_pagos
     OR (venta.descuento_venta_centimos > 0 AND descuento_items)
     OR (venta.total_centimos > 0 AND pagos_sin_monto > 0)
     OR (venta.total_centimos = 0 AND (cantidad_pagos <> 1
         OR NOT EXISTS (SELECT 1 FROM pagos_venta WHERE venta_id = venta.id AND recibido = 0))) THEN
    RAISE EXCEPTION 'Los totales de la venta no cuadran';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION validar_anulacion_venta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ventas WHERE id = NEW.venta_id AND estado = 'ANULADA') THEN
    RAISE EXCEPTION 'La anulación requiere cambiar el estado de la venta';
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER ventas_estado
  BEFORE INSERT OR UPDATE ON ventas FOR EACH ROW EXECUTE FUNCTION proteger_estado_venta();
CREATE TRIGGER ventas_no_borrar
  BEFORE DELETE OR TRUNCATE ON ventas FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_venta();
CREATE CONSTRAINT TRIGGER ventas_totales
  AFTER INSERT ON ventas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validar_totales_venta();
CREATE TRIGGER lineas_venta_insercion
  BEFORE INSERT ON lineas_venta FOR EACH ROW EXECUTE FUNCTION proteger_detalle_venta();
CREATE TRIGGER lineas_venta_inmutables
  BEFORE UPDATE OR DELETE OR TRUNCATE ON lineas_venta FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_venta();
CREATE CONSTRAINT TRIGGER lineas_venta_totales
  AFTER INSERT ON lineas_venta DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validar_totales_venta();
CREATE TRIGGER pagos_venta_insercion
  BEFORE INSERT ON pagos_venta FOR EACH ROW EXECUTE FUNCTION proteger_detalle_venta();
CREATE TRIGGER pagos_venta_inmutables
  BEFORE UPDATE OR DELETE OR TRUNCATE ON pagos_venta FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_venta();
CREATE CONSTRAINT TRIGGER pagos_venta_totales
  AFTER INSERT ON pagos_venta DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validar_totales_venta();
CREATE TRIGGER anulaciones_venta_inmutables
  BEFORE UPDATE OR DELETE OR TRUNCATE ON anulaciones_venta FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_venta();
CREATE CONSTRAINT TRIGGER anulaciones_venta_estado
  AFTER INSERT ON anulaciones_venta DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validar_anulacion_venta();
CREATE TRIGGER correlativos_venta_no_borrar
  BEFORE DELETE OR TRUNCATE ON correlativos_venta FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_venta();
CREATE TRIGGER correlativos_venta_generados
  BEFORE INSERT OR UPDATE ON correlativos_venta FOR EACH ROW EXECUTE FUNCTION proteger_correlativo_venta();
CREATE CONSTRAINT TRIGGER correlativos_venta_usados
  AFTER INSERT OR UPDATE ON correlativos_venta DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validar_correlativo_venta();
