-- =====================================================================
-- Portal de gestión mg&a · Documentos + Tablero diario
-- SQL consolidado e idempotente: se puede correr completo las veces que
-- haga falta. No borra datos cargados (salvo las cargas intermedias).
-- Pegar entero en Supabase → SQL Editor → Run.
--
-- Requiere la base del portal (user_roles, can_edit, is_firm_member).
-- No incluye las firmas/logos de document_assets: esos datos se cargan
-- aparte y no se publican en el repositorio.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. Chequeo de requisitos
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.can_edit(uuid)') IS NULL OR to_regprocedure('public.is_firm_member()') IS NULL THEN
    RAISE EXCEPTION 'Falta la base del portal (can_edit / is_firm_member). Correr primero supabase/schema.sql.';
  END IF;
END $$;


-- ---------------------------------------------------------------------
-- 1. Registro de cargas (última carga de cada base)
--    kind: 'cancelaciones' | 'tablero'
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.data_imports (
  kind text PRIMARY KEY,
  file_name text,
  row_count integer,
  total_rows integer,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.data_imports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS data_imports_read ON public.data_imports;
CREATE POLICY data_imports_read ON public.data_imports
  FOR SELECT TO authenticated USING (public.is_firm_member());
REVOKE ALL ON public.data_imports FROM anon;
GRANT SELECT ON public.data_imports TO authenticated;
GRANT ALL ON public.data_imports TO service_role;


-- ---------------------------------------------------------------------
-- 2. Documentos · Base de cancelados (Libre de deuda)
--    Se carga a una tabla intermedia y recién al final reemplaza la base:
--    si la carga se corta, la base anterior queda intacta.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cancelaciones (
  dni text PRIMARY KEY,
  tipo_doc text,
  apellido text,
  nombre text,
  padron text,
  fecha_pago text
);
CREATE TABLE IF NOT EXISTS public.cancelaciones_carga (LIKE public.cancelaciones INCLUDING ALL);

ALTER TABLE public.cancelaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cancelaciones_carga ENABLE ROW LEVEL SECURITY;  -- sin políticas: solo vía función
DROP POLICY IF EXISTS cancelaciones_read ON public.cancelaciones;
CREATE POLICY cancelaciones_read ON public.cancelaciones
  FOR SELECT TO authenticated USING (public.is_firm_member());
REVOKE ALL ON public.cancelaciones, public.cancelaciones_carga FROM anon, authenticated;
GRANT SELECT ON public.cancelaciones TO authenticated;
GRANT ALL ON public.cancelaciones, public.cancelaciones_carga TO service_role;

-- Versiones anteriores de la función (firma vieja)
DROP FUNCTION IF EXISTS public.import_cancelaciones(jsonb, boolean, text, integer);

CREATE OR REPLACE FUNCTION public.import_cancelaciones(
  _rows jsonb, _reset boolean, _final boolean, _file_name text, _total integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF NOT public.is_firm_member() THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF _reset THEN DELETE FROM public.cancelaciones_carga WHERE true; END IF;

  -- DISTINCT ON: un DNI repetido dentro del mismo tramo no rompe la carga
  INSERT INTO public.cancelaciones_carga (dni, tipo_doc, apellido, nombre, padron, fecha_pago)
  SELECT DISTINCT ON (r->>'dni') r->>'dni', r->>'tipo', r->>'apellido', r->>'nombre', r->>'padron', r->>'fecha'
  FROM jsonb_array_elements(coalesce(_rows, '[]'::jsonb)) r
  WHERE coalesce(r->>'dni', '') <> ''
  ORDER BY r->>'dni'
  ON CONFLICT (dni) DO UPDATE SET tipo_doc = EXCLUDED.tipo_doc, apellido = EXCLUDED.apellido,
    nombre = EXCLUDED.nombre, padron = EXCLUDED.padron, fecha_pago = EXCLUDED.fecha_pago;

  IF NOT _final THEN
    SELECT count(*) INTO n FROM public.cancelaciones_carga;
    RETURN n;
  END IF;

  -- Último tramo: reemplazo completo en una sola transacción
  DELETE FROM public.cancelaciones WHERE true;
  INSERT INTO public.cancelaciones SELECT * FROM public.cancelaciones_carga;
  DELETE FROM public.cancelaciones_carga WHERE true;
  SELECT count(*) INTO n FROM public.cancelaciones;

  INSERT INTO public.data_imports (kind, file_name, row_count, total_rows, uploaded_by, uploaded_at)
  VALUES ('cancelaciones', _file_name, n, _total, auth.uid(), now())
  ON CONFLICT (kind) DO UPDATE SET file_name = EXCLUDED.file_name, row_count = EXCLUDED.row_count,
    total_rows = EXCLUDED.total_rows, uploaded_by = EXCLUDED.uploaded_by, uploaded_at = EXCLUDED.uploaded_at;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.import_cancelaciones(jsonb, boolean, boolean, text, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_cancelaciones(jsonb, boolean, boolean, text, integer) TO authenticated;


-- ---------------------------------------------------------------------
-- 3. Documentos · Firmas y logos (Libre de deuda y Constancia)
--    Solo lectura para el equipo logueado. El contenido se carga aparte.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_assets (
  key text PRIMARY KEY,
  data_url text NOT NULL
);
ALTER TABLE public.document_assets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS document_assets_read ON public.document_assets;
CREATE POLICY document_assets_read ON public.document_assets
  FOR SELECT TO authenticated USING (public.is_firm_member());
REVOKE ALL ON public.document_assets FROM anon, authenticated;
GRANT SELECT ON public.document_assets TO authenticated;
GRANT ALL ON public.document_assets TO service_role;


-- ---------------------------------------------------------------------
-- 4. Tablero diario · Foto del padrón vigente (Hoja1 de la exportación)
--    Sin lectura directa: el equipo ve solo los totales por equipo
--    a través de tablero_resumen().
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tablero_cuentas (
  nro_doc text PRIMARY KEY,
  responsable text,
  equipo text,
  gestionada boolean NOT NULL DEFAULT false,
  positivo boolean NOT NULL DEFAULT false,
  plan boolean NOT NULL DEFAULT false,
  con_pago boolean NOT NULL DEFAULT false,
  cancela boolean NOT NULL DEFAULT false,
  deuda numeric NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS public.tablero_cuentas_carga (LIKE public.tablero_cuentas INCLUDING ALL);

ALTER TABLE public.tablero_cuentas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tablero_cuentas_carga ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tablero_cuentas_read ON public.tablero_cuentas;  -- sin vista individual
REVOKE ALL ON public.tablero_cuentas, public.tablero_cuentas_carga FROM anon, authenticated;
GRANT ALL ON public.tablero_cuentas, public.tablero_cuentas_carga TO service_role;


-- ---------------------------------------------------------------------
-- 5. Tablero diario · Objetivos y datos manuales (una sola fila)
--    Porcentajes guardados como fracción: 0.46 = 46 %.
--    Cobranza y ranking: carga manual.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tablero_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1)
);
ALTER TABLE public.tablero_config
  ADD COLUMN IF NOT EXISTS periodo text NOT NULL DEFAULT 'N1',
  ADD COLUMN IF NOT EXISTS padron date,
  ADD COLUMN IF NOT EXISTS fin_periodo date,
  ADD COLUMN IF NOT EXISTS obj_contacto numeric NOT NULL DEFAULT 0.46,
  ADD COLUMN IF NOT EXISTS obj_pp numeric NOT NULL DEFAULT 0.18,
  ADD COLUMN IF NOT EXISTS obj_pagos numeric NOT NULL DEFAULT 0.156,
  ADD COLUMN IF NOT EXISTS obj_cobranza numeric NOT NULL DEFAULT 0.033,
  ADD COLUMN IF NOT EXISTS obj_ranking text NOT NULL DEFAULT '4tos',
  ADD COLUMN IF NOT EXISTS cobrado numeric,
  ADD COLUMN IF NOT EXISTS pct_cobranza numeric,
  ADD COLUMN IF NOT EXISTS ranking text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
INSERT INTO public.tablero_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.tablero_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tablero_config_read ON public.tablero_config;
CREATE POLICY tablero_config_read ON public.tablero_config
  FOR SELECT TO authenticated USING (public.is_firm_member());
DROP POLICY IF EXISTS tablero_config_update ON public.tablero_config;
CREATE POLICY tablero_config_update ON public.tablero_config
  FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));
REVOKE ALL ON public.tablero_config FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.tablero_config TO authenticated;
GRANT ALL ON public.tablero_config TO service_role;


-- ---------------------------------------------------------------------
-- 6. Tablero diario · Carga del Excel del día (solo admin y senior)
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.import_tablero(jsonb, boolean, text, integer, date);

CREATE OR REPLACE FUNCTION public.import_tablero(
  _rows jsonb, _reset boolean, _final boolean, _file_name text, _total integer, _padron date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF NOT public.can_edit(auth.uid()) THEN RAISE EXCEPTION 'Solo admin o senior pueden actualizar el tablero'; END IF;
  IF _reset THEN DELETE FROM public.tablero_cuentas_carga WHERE true; END IF;

  INSERT INTO public.tablero_cuentas_carga (nro_doc, responsable, equipo, gestionada, positivo, plan, con_pago, cancela, deuda)
  SELECT DISTINCT ON (r->>'nro_doc') r->>'nro_doc', r->>'responsable', r->>'equipo',
         coalesce((r->>'gestionada')::boolean, false), coalesce((r->>'positivo')::boolean, false),
         coalesce((r->>'plan')::boolean, false), coalesce((r->>'con_pago')::boolean, false),
         coalesce((r->>'cancela')::boolean, false), coalesce((r->>'deuda')::numeric, 0)
  FROM jsonb_array_elements(coalesce(_rows, '[]'::jsonb)) r
  WHERE coalesce(r->>'nro_doc', '') <> ''
  ORDER BY r->>'nro_doc'
  ON CONFLICT (nro_doc) DO UPDATE SET responsable = EXCLUDED.responsable, equipo = EXCLUDED.equipo,
    gestionada = EXCLUDED.gestionada, positivo = EXCLUDED.positivo, plan = EXCLUDED.plan,
    con_pago = EXCLUDED.con_pago, cancela = EXCLUDED.cancela, deuda = EXCLUDED.deuda;

  IF NOT _final THEN
    SELECT count(*) INTO n FROM public.tablero_cuentas_carga;
    RETURN n;
  END IF;

  DELETE FROM public.tablero_cuentas WHERE true;
  INSERT INTO public.tablero_cuentas SELECT * FROM public.tablero_cuentas_carga;
  DELETE FROM public.tablero_cuentas_carga WHERE true;
  SELECT count(*) INTO n FROM public.tablero_cuentas;

  INSERT INTO public.data_imports (kind, file_name, row_count, total_rows, uploaded_by, uploaded_at)
  VALUES ('tablero', _file_name, n, _total, auth.uid(), now())
  ON CONFLICT (kind) DO UPDATE SET file_name = EXCLUDED.file_name, row_count = EXCLUDED.row_count,
    total_rows = EXCLUDED.total_rows, uploaded_by = EXCLUDED.uploaded_by, uploaded_at = EXCLUDED.uploaded_at;
  UPDATE public.tablero_config SET padron = coalesce(_padron, padron), updated_at = now() WHERE id = 1;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.import_tablero(jsonb, boolean, boolean, text, integer, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_tablero(jsonb, boolean, boolean, text, integer, date) TO authenticated;


-- ---------------------------------------------------------------------
-- 7. Tablero diario · Resumen por equipo y total (todo el equipo)
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.tablero_resumen();

CREATE FUNCTION public.tablero_resumen()
RETURNS TABLE (nivel text, nombre text, equipo text, padron integer, gestionadas integer, positivos integer,
               planes integer, pagos integer, cancelan integer, deuda numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_firm_member() THEN RETURN; END IF;
  RETURN QUERY
  SELECT 'total'::text, 'Total'::text, NULL::text, count(*)::int,
         count(*) FILTER (WHERE c.gestionada)::int, count(*) FILTER (WHERE c.positivo)::int,
         count(*) FILTER (WHERE c.plan)::int, count(*) FILTER (WHERE c.con_pago)::int,
         count(*) FILTER (WHERE c.cancela)::int, coalesce(sum(c.deuda), 0)
  FROM public.tablero_cuentas c
  HAVING count(*) > 0
  UNION ALL
  SELECT 'equipo', coalesce(c.equipo, 'Sin equipo'), c.equipo, count(*)::int,
         count(*) FILTER (WHERE c.gestionada)::int, count(*) FILTER (WHERE c.positivo)::int,
         count(*) FILTER (WHERE c.plan)::int, count(*) FILTER (WHERE c.con_pago)::int,
         count(*) FILTER (WHERE c.cancela)::int, coalesce(sum(c.deuda), 0)
  FROM public.tablero_cuentas c
  GROUP BY c.equipo;
END $$;
REVOKE ALL ON FUNCTION public.tablero_resumen() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.tablero_resumen() TO authenticated;


-- ---------------------------------------------------------------------
-- 8. Verificación (debería listar todo en "ok")
-- ---------------------------------------------------------------------
SELECT x.objeto, CASE WHEN x.existe THEN 'ok' ELSE 'FALTA' END AS estado
FROM (VALUES
  ('tabla data_imports',            to_regclass('public.data_imports') IS NOT NULL),
  ('tabla cancelaciones',           to_regclass('public.cancelaciones') IS NOT NULL),
  ('tabla document_assets',         to_regclass('public.document_assets') IS NOT NULL),
  ('tabla tablero_cuentas',         to_regclass('public.tablero_cuentas') IS NOT NULL),
  ('tabla tablero_config',          to_regclass('public.tablero_config') IS NOT NULL),
  ('función import_cancelaciones',  to_regprocedure('public.import_cancelaciones(jsonb,boolean,boolean,text,integer)') IS NOT NULL),
  ('función import_tablero',        to_regprocedure('public.import_tablero(jsonb,boolean,boolean,text,integer,date)') IS NOT NULL),
  ('función tablero_resumen',       to_regprocedure('public.tablero_resumen()') IS NOT NULL),
  ('firmas y logos cargados (5)',   (SELECT count(*) FROM public.document_assets) >= 5)
) AS x(objeto, existe);
