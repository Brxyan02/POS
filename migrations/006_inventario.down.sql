DROP TABLE movimientos_stock;
DROP FUNCTION rechazar_cambio_movimiento_stock();
DROP FUNCTION aplicar_movimiento_stock();
DROP TRIGGER variantes_stock_mediante_movimientos ON variantes;
DROP FUNCTION exigir_movimiento_para_cambiar_stock();
ALTER TABLE variantes DROP COLUMN stock_minimo, DROP COLUMN stock_actual;
