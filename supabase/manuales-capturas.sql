-- =====================================================================
-- Manuales · Capturas de los manuales de sistemas (almacenamiento privado)
-- Crea el bucket privado «manuales»: lo lee el equipo con sesión del estudio
-- y suben/reemplazan solo admin y senior. No borra nada. Idempotente.
-- Pegar entero en Supabase → SQL Editor → Run.
-- =====================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('manuales', 'manuales', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "manuales: leer equipo" ON storage.objects;
CREATE POLICY "manuales: leer equipo" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'manuales' AND public.is_firm_member());

DROP POLICY IF EXISTS "manuales: subir admin/senior" ON storage.objects;
CREATE POLICY "manuales: subir admin/senior" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'manuales' AND public.can_edit(auth.uid()));

DROP POLICY IF EXISTS "manuales: reemplazar admin/senior" ON storage.objects;
CREATE POLICY "manuales: reemplazar admin/senior" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'manuales' AND public.can_edit(auth.uid()))
  WITH CHECK (bucket_id = 'manuales' AND public.can_edit(auth.uid()));

DROP POLICY IF EXISTS "manuales: borrar admin/senior" ON storage.objects;
CREATE POLICY "manuales: borrar admin/senior" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'manuales' AND public.can_edit(auth.uid()));

-- Verificación (debería decir "ok")
SELECT CASE WHEN EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'manuales') THEN 'ok' ELSE 'FALTA' END AS capturas_de_manuales;
