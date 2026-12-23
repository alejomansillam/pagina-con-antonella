-- =====================================================================
-- Tablero · Objetivo «Canceladas» (lo mide la cartera 111)
-- Solo agrega una columna en carteras: no borra ni modifica datos.
-- Idempotente. Pegar entero en Supabase → SQL Editor → Run.
-- =====================================================================

ALTER TABLE public.carteras ADD COLUMN IF NOT EXISTS obj_canceladas numeric;

-- Verificación (debería decir "ok")
SELECT CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'carteras' AND column_name = 'obj_canceladas')
  THEN 'ok' ELSE 'FALTA' END AS objetivo_canceladas;
