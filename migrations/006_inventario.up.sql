ALTER TABLE variantes
  ADD COLUMN stock_actual integer NOT NULL DEFAULT 0 CHECK (stock_actual >= 0),
  ADD COLUMN stock_minimo integer NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0);

CREATE TABLE movimientos_stock (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variante_id uuid NOT NULL REFERENCES variantes (id),
  tipo text NOT NULL,
  cantidad integer NOT NULL,
  motivo text NOT NULL CHECK (btrim(motivo) <> '' AND char_length(motivo) <= 240),
  usuario_id uuid NOT NULL REFERENCES usuarios (id),
  ocurrido_en timestamptz NOT NULL DEFAULT now(),
  venta_id uuid,
  CHECK (
    (tipo = 'INGRESO' AND cantidad > 0 AND venta_id IS NULL)
    OR (tipo = 'AJUSTE' AND cantidad <> 0 AND venta_id IS NULL)
    OR (tipo = 'VENTA' AND cantidad < 0 AND venta_id IS NOT NULL)
    OR (tipo = 'ANULACION' AND cantidad > 0 AND venta_id IS NOT NULL)
  )
);

CREATE INDEX movimientos_stock_variante_idx ON movimientos_stock (variante_id, ocurrido_en DESC, id DESC);
CREATE INDEX movimientos_stock_usuario_idx ON movimientos_stock (usuario_id);
CREATE UNIQUE INDEX movimientos_stock_venta_idx ON movimientos_stock (venta_id, tipo, variante_id)
  WHERE venta_id IS NOT NULL;

CREATE FUNCTION aplicar_movimiento_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE variantes SET stock_actual = stock_actual + NEW.cantidad WHERE id = NEW.variante_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER movimientos_stock_aplicar
  AFTER INSERT ON movimientos_stock
  FOR EACH ROW EXECUTE FUNCTION aplicar_movimiento_stock();

CREATE FUNCTION exigir_movimiento_para_cambiar_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.stock_actual <> 0)
     OR (TG_OP = 'UPDATE' AND pg_trigger_depth() = 1 AND NEW.stock_actual IS DISTINCT FROM OLD.stock_actual) THEN
    RAISE EXCEPTION 'El stock actual solo cambia mediante movimientos' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER variantes_stock_mediante_movimientos
  BEFORE INSERT OR UPDATE OF stock_actual ON variantes
  FOR EACH ROW EXECUTE FUNCTION exigir_movimiento_para_cambiar_stock();

CREATE FUNCTION rechazar_cambio_movimiento_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Los movimientos de stock no se modifican ni se eliminan';
END;
$$;

CREATE TRIGGER movimientos_stock_solo_insercion
  BEFORE UPDATE OR DELETE OR TRUNCATE ON movimientos_stock
  FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_movimiento_stock();
