-- ============================================================
-- Quitar artículos que no corresponden a la gestión del estudio
--   · Producto e Ingeniería: ciclo de entrega
--   · Comercial y Soporte: ciclo de cliente
--   · Cómo escalar un bloqueo
-- Se puede correr más de una vez (si ya no están, no hace nada).
-- Los favoritos y el progreso de lectura de esos artículos se borran solos (ON DELETE CASCADE).
-- ============================================================

-- 1) Vista previa: qué se va a borrar (correr esto solo primero si querés revisar)
SELECT a.slug, a.title, c.name AS categoria
FROM public.articles a
JOIN public.categories c ON c.id = a.category_id
WHERE a.title ILIKE '%ciclo de entrega%'
   OR a.title ILIKE '%ciclo de cliente%'
   OR a.title ILIKE '%escalar un bloqueo%';

-- 2) Borrar los artículos
DELETE FROM public.articles
WHERE title ILIKE '%ciclo de entrega%'
   OR title ILIKE '%ciclo de cliente%'
   OR title ILIKE '%escalar un bloqueo%';

-- 3) Si quedaron categorías «Producto e Ingeniería» o «Comercial y Soporte» vacías, se borran también
DELETE FROM public.categories c
WHERE (c.name ILIKE '%producto e ingenier%' OR c.name ILIKE '%comercial y soporte%'
       OR c.title ILIKE '%producto e ingenier%' OR c.title ILIKE '%comercial y soporte%')
  AND NOT EXISTS (SELECT 1 FROM public.articles a WHERE a.category_id = c.id);
