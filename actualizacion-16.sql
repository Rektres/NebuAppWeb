-- ============================================================
-- Actualización 16: Soporte de dosis decimales (ml, mg, etc.) en Vitaminas
-- ============================================================
-- Permite almacenar cantidades decimales (ej. 2.5 ml, 1.25 mg)
-- directamente en las tablas de vitaminas sin restringir a enteros.

alter table if exists vitaminas_tipos
  alter column gotas_default type numeric using gotas_default::numeric;

alter table if exists vitaminas_tipos_log
  alter column gotas type numeric using gotas::numeric;

alter table if exists vitaminas
  alter column gotas type numeric using gotas::numeric;
