-- =====================================================================
-- Fotos del equipo · Categoría (OPCIONAL)
-- Solo agrega una columna: no borra ni modifica fotos existentes.
-- Las fotos que ya están quedan como «Otras». Idempotente.
-- Pegar entero en Supabase → SQL Editor → Run.
-- =====================================================================

ALTER TABLE public.gallery_photos ADD COLUMN IF NOT EXISTS category text;

-- Solo valores de la lista del portal (o vacío)
ALTER TABLE public.gallery_photos DROP CONSTRAINT IF EXISTS gallery_photos_category_check;
ALTER TABLE public.gallery_photos ADD CONSTRAINT gallery_photos_category_check
  CHECK (category IS NULL OR category IN ('Festejos', 'Equipo', 'Capacitación', 'Oficina', 'Otras'));

-- Verificación (debería decir "ok")
SELECT CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'gallery_photos' AND column_name = 'category')
  THEN 'ok' ELSE 'FALTA' END AS categoria_de_fotos;
