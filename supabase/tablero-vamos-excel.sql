-- =====================================================================
-- Tablero · Respetar el cuadro «Cómo vamos» del Excel (VAMOS y Falta)
-- Solo agrega una columna en carteras: no borra ni modifica datos.
-- Idempotente. Pegar entero en Supabase → SQL Editor → Run.
-- =====================================================================

ALTER TABLE public.carteras ADD COLUMN IF NOT EXISTS vamos_excel jsonb;

-- Verificación (debería decir "ok")
SELECT CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'carteras' AND column_name = 'vamos_excel')
  THEN 'ok' ELSE 'FALTA' END AS como_vamos_del_excel;
