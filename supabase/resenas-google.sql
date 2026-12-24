-- =====================================================================
-- Reseñas de Google: las ve todo el equipo; las cargan y editan admin/senior.
-- Idempotente. Pegar entero en Supabase → SQL Editor → Run.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.resenas_google (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  autor text NOT NULL CHECK (btrim(autor) <> ''),
  estrellas smallint NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  texto text NOT NULL DEFAULT '',
  fecha date NOT NULL DEFAULT current_date,
  mencion text,                       -- integrante del equipo que nombra la reseña (opcional)
  creado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.resenas_google TO authenticated;
GRANT ALL ON public.resenas_google TO service_role;
ALTER TABLE public.resenas_google ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS resenas_leer ON public.resenas_google;
CREATE POLICY resenas_leer ON public.resenas_google FOR SELECT TO authenticated
  USING (public.is_firm_member());

DROP POLICY IF EXISTS resenas_editar ON public.resenas_google;
CREATE POLICY resenas_editar ON public.resenas_google FOR ALL TO authenticated
  USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));

-- Verificación: tiene que decir "ok"
SELECT 'tabla resenas_google' AS objeto,
       CASE WHEN to_regclass('public.resenas_google') IS NOT NULL THEN 'ok' ELSE 'FALTA' END AS estado;
