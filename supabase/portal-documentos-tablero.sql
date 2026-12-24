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
--    La puede cargar cualquiera del equipo; con una sola carga queda
--    actualizada para todos.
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
-- 4. Carteras (abogados): 1135 · 1ra vuelta, 1142 · 2da vuelta,
--    111 · 4ta vuelta. Cada una con sus objetivos y datos manuales.
--    Objetivos en fracción (0.46 = 46 %); vacío = sin objetivo definido.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.carteras (
  codigo text PRIMARY KEY,
  vuelta text,
  senior text,
  orden integer NOT NULL DEFAULT 0,
  periodo text NOT NULL DEFAULT 'N1',
  padron date,
  obj_contacto numeric,
  obj_pp numeric,
  obj_pagos numeric,
  obj_cobranza numeric,
  obj_ranking text,
  cobrado numeric,
  pct_cobranza numeric,
  ranking text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Planes de pago tal como los registra quien arma el Excel (col. «Refinanciaciones
-- Activas» de «tablero EQUIPO»): {"Equipo A": 274, …, "total": 718}.
-- Vacío = se cuentan los planes activos a hoy de Hoja1.
ALTER TABLE public.carteras ADD COLUMN IF NOT EXISTS planes_excel jsonb;
-- Objetivo «Canceladas»: solo carteras cuyo Excel trae esa fila (hoy, la 111).
ALTER TABLE public.carteras ADD COLUMN IF NOT EXISTS obj_canceladas numeric;
-- Lo que dice el cuadro «Cómo vamos» del Excel (VAMOS y Falta por indicador), tal cual: manda sobre el cálculo.
ALTER TABLE public.carteras ADD COLUMN IF NOT EXISTS vamos_excel jsonb;

-- 1135: se conservan los objetivos y la cobranza ya cargados
DO $$
BEGIN
  IF to_regclass('public.tablero_config') IS NOT NULL THEN
    INSERT INTO public.carteras (codigo, vuelta, orden, periodo, padron, obj_contacto, obj_pp, obj_pagos,
                                 obj_cobranza, obj_ranking, cobrado, pct_cobranza, ranking)
    SELECT '1135', '1ra vuelta', 1, tc.periodo, tc.padron, tc.obj_contacto, tc.obj_pp, tc.obj_pagos,
           tc.obj_cobranza, tc.obj_ranking, tc.cobrado, tc.pct_cobranza, tc.ranking
    FROM public.tablero_config tc WHERE tc.id = 1
    ON CONFLICT (codigo) DO NOTHING;
  END IF;
END $$;
INSERT INTO public.carteras (codigo, vuelta, orden, obj_contacto, obj_pp, obj_pagos, obj_cobranza, obj_ranking)
VALUES ('1135', '1ra vuelta', 1, 0.46, 0.18, 0.156, 0.033, '4tos')
ON CONFLICT (codigo) DO NOTHING;
INSERT INTO public.carteras (codigo, vuelta, senior, orden) VALUES
  ('1142', '2da vuelta', 'Moriana Rey', 2),
  ('111',  '4ta vuelta', 'Rocío López', 3)
ON CONFLICT (codigo) DO NOTHING;

ALTER TABLE public.carteras ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS carteras_read ON public.carteras;
CREATE POLICY carteras_read ON public.carteras
  FOR SELECT TO authenticated USING (public.is_firm_member());
DROP POLICY IF EXISTS carteras_update ON public.carteras;
CREATE POLICY carteras_update ON public.carteras
  FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));
REVOKE ALL ON public.carteras FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.carteras TO authenticated;
GRANT ALL ON public.carteras TO service_role;


-- ---------------------------------------------------------------------
-- 5. Tablero diario · Foto del padrón vigente por cartera (Hoja1)
--    Sin lectura directa: el equipo ve solo totales vía tablero_resumen().
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tablero_cuentas (
  cartera text NOT NULL DEFAULT '1135',
  nro_doc text NOT NULL,
  responsable text,
  equipo text,
  gestionada boolean NOT NULL DEFAULT false,
  positivo boolean NOT NULL DEFAULT false,
  plan boolean NOT NULL DEFAULT false,
  con_pago boolean NOT NULL DEFAULT false,
  cancela boolean NOT NULL DEFAULT false,
  deuda numeric NOT NULL DEFAULT 0,
  PRIMARY KEY (cartera, nro_doc)
);
-- Versión anterior (una sola cartera): se suma la columna y la clave pasa a (cartera, nro_doc)
ALTER TABLE public.tablero_cuentas ADD COLUMN IF NOT EXISTS cartera text NOT NULL DEFAULT '1135';
DO $$
DECLARE pk text;
BEGIN
  SELECT conname INTO pk FROM pg_constraint
  WHERE conrelid = 'public.tablero_cuentas'::regclass AND contype = 'p' AND array_length(conkey, 1) = 1;
  IF pk IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.tablero_cuentas DROP CONSTRAINT %I', pk);
    ALTER TABLE public.tablero_cuentas ADD PRIMARY KEY (cartera, nro_doc);
  END IF;
END $$;

-- Tabla intermedia de carga (solo datos en tránsito): se recrea con la misma forma
DROP TABLE IF EXISTS public.tablero_cuentas_carga;
CREATE TABLE public.tablero_cuentas_carga (LIKE public.tablero_cuentas INCLUDING ALL);

ALTER TABLE public.tablero_cuentas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tablero_cuentas_carga ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tablero_cuentas_read ON public.tablero_cuentas;
REVOKE ALL ON public.tablero_cuentas, public.tablero_cuentas_carga FROM anon, authenticated;
GRANT ALL ON public.tablero_cuentas, public.tablero_cuentas_carga TO service_role;

-- Registro de la última carga: pasa de 'tablero' a 'tablero:1135'
UPDATE public.data_imports SET kind = 'tablero:1135'
WHERE kind = 'tablero' AND NOT EXISTS (SELECT 1 FROM public.data_imports WHERE kind = 'tablero:1135');


-- ---------------------------------------------------------------------
-- 5b. Tablero diario · Historial: una foto de totales por día, cartera y
--     equipo (equipo '' = total de la cartera). Sirve para mostrar qué
--     avanzó desde la carga anterior. Sin datos individuales.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tablero_historial (
  cartera text NOT NULL,
  fecha date NOT NULL,
  equipo text NOT NULL DEFAULT '',
  padron integer NOT NULL DEFAULT 0,
  gestionadas integer NOT NULL DEFAULT 0,
  positivos integer NOT NULL DEFAULT 0,
  planes integer NOT NULL DEFAULT 0,
  pagos integer NOT NULL DEFAULT 0,
  cargado_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cartera, fecha, equipo)
);
ALTER TABLE public.tablero_historial ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tablero_historial_read ON public.tablero_historial;
CREATE POLICY tablero_historial_read ON public.tablero_historial
  FOR SELECT TO authenticated USING (public.is_firm_member());
REVOKE ALL ON public.tablero_historial FROM anon, authenticated;
GRANT SELECT ON public.tablero_historial TO authenticated;
GRANT ALL ON public.tablero_historial TO service_role;

-- Guarda (o reemplaza, si se carga dos veces el mismo día) la foto de hoy de una cartera
CREATE OR REPLACE FUNCTION public.guardar_historial(_cartera text, _fecha date DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.tablero_historial (cartera, fecha, equipo, padron, gestionadas, positivos, planes, pagos, cargado_at)
  SELECT _cartera,
         coalesce(_fecha, (now() AT TIME ZONE 'America/Argentina/Cordoba')::date),
         coalesce(g.equipo, ''),
         count(*)::int, count(*) FILTER (WHERE c.gestionada)::int, count(*) FILTER (WHERE c.positivo)::int,
         -- Planes: los del Excel (Refinanciaciones Activas) si están; si no, los de la exportación
         coalesce((k.planes_excel ->> coalesce(g.equipo, 'total'))::numeric::int, count(*) FILTER (WHERE c.plan)::int),
         count(*) FILTER (WHERE c.con_pago)::int, now()
  FROM public.tablero_cuentas c
  CROSS JOIN LATERAL (VALUES (c.equipo), (NULL::text)) AS g(equipo)
  LEFT JOIN public.carteras k ON k.codigo = c.cartera
  WHERE c.cartera = _cartera
  GROUP BY g.equipo, k.planes_excel
  ON CONFLICT (cartera, fecha, equipo) DO UPDATE SET padron = EXCLUDED.padron, gestionadas = EXCLUDED.gestionadas,
    positivos = EXCLUDED.positivos, planes = EXCLUDED.planes, pagos = EXCLUDED.pagos, cargado_at = EXCLUDED.cargado_at;
$$;
REVOKE ALL ON FUNCTION public.guardar_historial(text, date) FROM public, anon, authenticated;

-- Punto de partida: la foto de lo que ya está cargado, con la fecha de su última carga
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT c.cartera,
             (SELECT (d.uploaded_at AT TIME ZONE 'America/Argentina/Cordoba')::date
              FROM public.data_imports d WHERE d.kind = 'tablero:' || c.cartera) AS fecha
           FROM public.tablero_cuentas c
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.tablero_historial h WHERE h.cartera = r.cartera) THEN
      PERFORM public.guardar_historial(r.cartera, r.fecha);
    END IF;
  END LOOP;
END $$;

-- Mi equipo: cartera y equipo del usuario según su usuario de GM (columna Responsable)
CREATE OR REPLACE FUNCTION public.mi_equipo()
RETURNS TABLE (cartera text, equipo text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.cartera, c.equipo
  FROM public.tablero_cuentas c
  WHERE public.is_firm_member()
    AND lower(c.responsable) IN (
      SELECT lower(trim(gm_username)) FROM public.profiles WHERE id = auth.uid() AND nullif(trim(gm_username), '') IS NOT NULL
      UNION
      SELECT lower(trim(gm_username)) FROM public.staff_directory WHERE user_id = auth.uid() AND nullif(trim(gm_username), '') IS NOT NULL)
  GROUP BY c.cartera, c.equipo
  ORDER BY count(*) DESC
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.mi_equipo() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mi_equipo() TO authenticated;


-- ---------------------------------------------------------------------
-- 6. Tablero diario · Carga del Excel del día por cartera (admin y senior)
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.import_tablero(jsonb, boolean, text, integer, date);
DROP FUNCTION IF EXISTS public.import_tablero(jsonb, boolean, boolean, text, integer, date);

CREATE OR REPLACE FUNCTION public.import_tablero(
  _cartera text, _rows jsonb, _reset boolean, _final boolean, _file_name text, _total integer, _padron date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF NOT public.can_edit(auth.uid()) THEN RAISE EXCEPTION 'Solo admin o senior pueden actualizar el tablero'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.carteras WHERE codigo = _cartera) THEN
    RAISE EXCEPTION 'Cartera % no existe', _cartera;
  END IF;
  IF _reset THEN DELETE FROM public.tablero_cuentas_carga WHERE cartera = _cartera; END IF;

  INSERT INTO public.tablero_cuentas_carga (cartera, nro_doc, responsable, equipo, gestionada, positivo, plan, con_pago, cancela, deuda)
  SELECT DISTINCT ON (r->>'nro_doc') _cartera, r->>'nro_doc', r->>'responsable', r->>'equipo',
         coalesce((r->>'gestionada')::boolean, false), coalesce((r->>'positivo')::boolean, false),
         coalesce((r->>'plan')::boolean, false), coalesce((r->>'con_pago')::boolean, false),
         coalesce((r->>'cancela')::boolean, false), coalesce((r->>'deuda')::numeric, 0)
  FROM jsonb_array_elements(coalesce(_rows, '[]'::jsonb)) r
  WHERE coalesce(r->>'nro_doc', '') <> ''
  ORDER BY r->>'nro_doc'
  ON CONFLICT (cartera, nro_doc) DO UPDATE SET responsable = EXCLUDED.responsable, equipo = EXCLUDED.equipo,
    gestionada = EXCLUDED.gestionada, positivo = EXCLUDED.positivo, plan = EXCLUDED.plan,
    con_pago = EXCLUDED.con_pago, cancela = EXCLUDED.cancela, deuda = EXCLUDED.deuda;

  IF NOT _final THEN
    SELECT count(*) INTO n FROM public.tablero_cuentas_carga WHERE cartera = _cartera;
    RETURN n;
  END IF;

  -- Último tramo: reemplaza solo la foto de esta cartera
  DELETE FROM public.tablero_cuentas WHERE cartera = _cartera;
  INSERT INTO public.tablero_cuentas SELECT * FROM public.tablero_cuentas_carga WHERE cartera = _cartera;
  DELETE FROM public.tablero_cuentas_carga WHERE cartera = _cartera;
  SELECT count(*) INTO n FROM public.tablero_cuentas WHERE cartera = _cartera;

  INSERT INTO public.data_imports (kind, file_name, row_count, total_rows, uploaded_by, uploaded_at)
  VALUES ('tablero:' || _cartera, _file_name, n, _total, auth.uid(), now())
  ON CONFLICT (kind) DO UPDATE SET file_name = EXCLUDED.file_name, row_count = EXCLUDED.row_count,
    total_rows = EXCLUDED.total_rows, uploaded_by = EXCLUDED.uploaded_by, uploaded_at = EXCLUDED.uploaded_at;
  UPDATE public.carteras SET padron = coalesce(_padron, padron), updated_at = now() WHERE codigo = _cartera;
  PERFORM public.guardar_historial(_cartera);
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.import_tablero(text, jsonb, boolean, boolean, text, integer, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_tablero(text, jsonb, boolean, boolean, text, integer, date) TO authenticated;


-- ---------------------------------------------------------------------
-- 7. Tablero diario · Resumen por cartera: total y por equipo (todo el equipo)
--    Planes de pago: los cargados a mano en el Excel (Refinanciaciones
--    Activas) cuando están; si no, los planes activos a hoy de Hoja1.
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.tablero_resumen();

CREATE FUNCTION public.tablero_resumen()
RETURNS TABLE (cartera text, nivel text, nombre text, equipo text, padron integer, gestionadas integer,
               positivos integer, planes integer, pagos integer, cancelan integer, deuda numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_firm_member() THEN RETURN; END IF;
  RETURN QUERY
  SELECT c.cartera, 'total'::text, 'Total'::text, NULL::text, count(*)::int,
         count(*) FILTER (WHERE c.gestionada)::int, count(*) FILTER (WHERE c.positivo)::int,
         coalesce((k.planes_excel ->> 'total')::numeric::int, count(*) FILTER (WHERE c.plan)::int),
         count(*) FILTER (WHERE c.con_pago)::int,
         count(*) FILTER (WHERE c.cancela)::int, coalesce(sum(c.deuda), 0)
  FROM public.tablero_cuentas c
  LEFT JOIN public.carteras k ON k.codigo = c.cartera
  GROUP BY c.cartera, k.planes_excel
  UNION ALL
  SELECT c.cartera, 'equipo', coalesce(c.equipo, 'Sin equipo'), c.equipo, count(*)::int,
         count(*) FILTER (WHERE c.gestionada)::int, count(*) FILTER (WHERE c.positivo)::int,
         coalesce((k.planes_excel ->> coalesce(c.equipo, 'Sin equipo'))::numeric::int, count(*) FILTER (WHERE c.plan)::int),
         count(*) FILTER (WHERE c.con_pago)::int,
         count(*) FILTER (WHERE c.cancela)::int, coalesce(sum(c.deuda), 0)
  FROM public.tablero_cuentas c
  LEFT JOIN public.carteras k ON k.codigo = c.cartera
  GROUP BY c.cartera, c.equipo, k.planes_excel;
END $$;
REVOKE ALL ON FUNCTION public.tablero_resumen() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.tablero_resumen() TO authenticated;


-- ---------------------------------------------------------------------
-- 8. Equipos: equipo de la 111 (4ta vuelta) y senior de la 1142
--    Los integrantes se cargan desde el portal (Equipos → Editar).
-- ---------------------------------------------------------------------
INSERT INTO public.teams (name, color, leader, description, position)
SELECT '111', 'neutral', 'Rocío López', 'Abogado 111 · 4ta vuelta', coalesce(max(position), 0) + 1
FROM public.teams
ON CONFLICT (name) DO NOTHING;
UPDATE public.teams SET leader = 'Moriana Rey'
WHERE name ILIKE '%1142%' AND coalesce(leader, '') = '';


-- ---------------------------------------------------------------------
-- 9. Fichas del equipo (Agenda): una sola ficha por persona
--    Une las fichas repetidas (mismo usuario de GM, o mismo nombre sin
--    importar tildes, mayúsculas ni el orden nombre/apellido) y deja un
--    candado para que no se vuelvan a duplicar.
--    Se conserva la ficha vinculada a un usuario (o la más completa) y se
--    le pasan los datos que le falten de las repetidas.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.norm_nombre(_t text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT array_to_string(ARRAY(
    SELECT w FROM unnest(string_to_array(
      trim(regexp_replace(lower(translate(coalesce(_t, ''), 'áéíóúÁÉÍÓÚàèìòùäëïöüÄËÏÖÜñÑ.', 'aeiouaeiouaeiouaeiouaeiounn ')), '\s+', ' ', 'g')), ' ')) AS w
    WHERE w <> '' ORDER BY w), ' ')
$$;

DO $$
DECLARE
  g record;
  keep uuid;
  unidas integer := 0;
BEGIN
  FOR g IN
    SELECT clave, array_agg(id ORDER BY (user_id IS NOT NULL) DESC,
             ((gm_username IS NOT NULL)::int + (whatsapp IS NOT NULL)::int + (internal_email IS NOT NULL)::int
              + (microsip_ext IS NOT NULL)::int + (birth_day IS NOT NULL)::int) DESC,
             position, created_at) AS ids
    FROM (
      SELECT id, user_id, gm_username, whatsapp, internal_email, microsip_ext, birth_day, position, created_at,
             unnest(ARRAY['gm:' || nullif(lower(trim(gm_username)), ''), 'n:' || public.norm_nombre(full_name)]) AS clave
      FROM public.staff_directory
    ) x
    WHERE clave IS NOT NULL
    GROUP BY clave
    HAVING count(*) > 1
  LOOP
    keep := g.ids[1];
    -- puede que alguna ya se haya unido en una vuelta anterior del bucle
    IF NOT EXISTS (SELECT 1 FROM public.staff_directory WHERE id = keep) THEN CONTINUE; END IF;
    UPDATE public.staff_directory k SET
      user_id        = coalesce(k.user_id, d.user_id),
      nickname       = coalesce(k.nickname, d.nickname),
      gm_username    = coalesce(k.gm_username, d.gm_username),
      microsip_ext   = coalesce(k.microsip_ext, d.microsip_ext),
      whatsapp       = coalesce(k.whatsapp, d.whatsapp),
      whatsapp_alt   = coalesce(k.whatsapp_alt, d.whatsapp_alt),
      internal_email = coalesce(k.internal_email, d.internal_email),
      role_title     = coalesce(k.role_title, d.role_title),
      team           = coalesce(k.team, d.team),
      birth_day      = coalesce(k.birth_day, d.birth_day),
      birth_month    = coalesce(k.birth_month, d.birth_month)
    FROM (
      SELECT (array_agg(user_id) FILTER (WHERE user_id IS NOT NULL))[1] AS user_id,
             max(nickname) AS nickname, max(gm_username) AS gm_username, max(microsip_ext) AS microsip_ext,
             max(whatsapp) AS whatsapp, max(whatsapp_alt) AS whatsapp_alt, max(internal_email) AS internal_email,
             max(role_title) AS role_title, max(team) AS team, max(birth_day) AS birth_day, max(birth_month) AS birth_month
      FROM public.staff_directory WHERE id = ANY (g.ids) AND id <> keep
    ) d
    WHERE k.id = keep;
    DELETE FROM public.staff_directory WHERE id = ANY (g.ids) AND id <> keep;
    unidas := unidas + 1;
  END LOOP;
  RAISE NOTICE 'Fichas repetidas unidas: %', unidas;
END $$;

-- Candado: no se puede cargar dos veces la misma persona ni el mismo usuario de GM
CREATE UNIQUE INDEX IF NOT EXISTS staff_directory_persona_unica
  ON public.staff_directory (public.norm_nombre(full_name));
CREATE UNIQUE INDEX IF NOT EXISTS staff_directory_gm_unico
  ON public.staff_directory (lower(trim(gm_username))) WHERE nullif(trim(gm_username), '') IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS staff_directory_usuario_unico
  ON public.staff_directory (user_id) WHERE user_id IS NOT NULL;


-- ---------------------------------------------------------------------
-- 10. Lectura obligatoria: Protocolo de tono de voz Naranja X (mora tardía)
--     Manual en Procesos Operativos, obligatorio para todo el equipo.
--     Si ya existe, se actualiza el texto (no se duplica).
-- ---------------------------------------------------------------------
INSERT INTO public.articles (category_id, slug, title, summary, body, reading_minutes, is_required, position)
SELECT c.id, 'protocolo-tono-naranja-x',
       'Protocolo de tono de voz Naranja X (mora tardía)',
       'La guía oficial de Naranja X para hablar y escribirle a un cliente en mora: estructura del mensaje, palabras permitidas y prohibidas, y frases sugeridas.',
       'Guía oficial de Naranja X (Anexo III) para todas las comunicaciones de **mora tardía**: WhatsApp, Chattigo, email, SMS y llamadas. Todo mensaje que mandemos tiene que cumplirla.

## La premisa

El tono de Naranja X es **cercano, claro, transparente y constructivo**. En la cobranza, la premisa es **ayudar al cliente a regularizar su situación, no intimidarlo ni estigmatizarlo**.

## Pilares de contenido

- **Empatía y respeto:** el cliente puede estar atravesando una dificultad económica. Hablarle con respeto, sin lenguaje amenazante, agresivo o culpabilizador.
- **Claridad y simplicidad:** sin modismos jurídicos ni tecnicismos. El cliente tiene que entender cuánto debe, cuál es el beneficio u oferta, cuándo y cómo pagar.
- **Transparencia:** montos, fechas límite, intereses, descuentos y consecuencias **reales**. Informar días y horarios de atención y presentarse con el nombre de la empresa.
- **Orientación a la solución:** enfocarse en cómo ayudarlo a resolverlo hoy (cuotas, descuentos, refinanciación), no solo en exigir el pago.
- **Privacidad:** no incluir datos sensibles como **DNI y apellido** en las comunicaciones.

## No amenazamos y no juzgamos

- Evitar infundir temor legal o presión temporal excesiva: el contacto tiene que ser un asesoramiento útil.
- No preguntar por qué usó la tarjeta o por qué compró. Nadie elige tener deuda: algo pasó que no pudo cumplir.

## Objeciones frecuentes

- «No puedo pagar ese monto» → «Entendemos tu situación. ¿De cuánto dinero disponés hoy para que busquemos una refinanciación que se adapte a tu presupuesto?»
- «Desconozco la deuda / Ya pagué» → «Gracias por avisarnos. Te pedimos por favor el comprobante o te guiamos para verificar el estado de tu cuenta.»
- «No soy la persona que buscan» → «Disculpá las molestias. Vamos a actualizar ahora la base para no volver a contactarte a este número.»

## Estructura de todo mensaje (WhatsApp, email, SMS)

1. **Identificación transparente:** nombre del estudio + Naranja X + nombre del titular (sin datos sensibles).
2. **Contexto claro:** el motivo del contacto.
3. **Propuesta / solución:** el detalle de la propuesta, con plazos.
4. **Llamado a la acción:** directo y seguro, hacia el canal oficial del estudio.

Cómo se arma cada parte:

- **Inicio · cercanía:** nombre propio y saludo cálido, sin mayúsculas duras ni negritas.
- **Motivo · claridad, sin culpas ni amenazas:** «deuda vencida», «cuenta en mora», «en nuestro estudio jurídico».
- **Propuesta · colaboración:** 1 o 2 opciones, no todas juntas. Frases que ponen al cliente en el centro. Dejar margen de negociación.
- **Urgencia sin amenaza · plazo concreto:** «Si hacés un compromiso de pago hoy, vas a evitar que tu deuda se incremente.» «Podemos llegar a un acuerdo en las próximas 48 h hábiles.»
- **Cierre · disponibilidad y confianza:** «¿En qué horario podemos charlar?» «Estoy para ayudarte.» «Estos son nuestros horarios.»

## Por canal

- **Llamadas:** validar la identidad del titular antes de mencionar la deuda. Prohibido dejar mensajes a terceros (familiares, empleadores).
- **WhatsApp:** informar siempre días y horarios de atención. Responder dentro de las **2 horas** (mora tardía).
- **Email:** en el asunto, nada de mayúsculas sostenidas, signos excesivos (¡¡!!) ni palabras como «URGENTE», «ULTIMÁTUM», «LEGAL» o «BENEFICIO EXCLUSIVO». Ejemplo: «[Nombre], ponete al día con tu tarjeta Naranja X y aprovechá esta opción de pago».

## Buenas prácticas

- Evitar lenguaje marketinero: nada de «Exclusivo», «Solo para vos» o «Solo por hoy». Nombrar el beneficio real.
- Ponernos siempre a disposición, con trato cercano y empático.
- Preferir **«descuento»** o **«bonificación»** en lugar de «quita».
- Construir soluciones en conjunto.

## Sí se puede mencionar

Beneficio · Oportunidad · Quita · Alternativas · Cuotas · Libre deuda · Situación crítica · Instancia legal · Instancia judicial · Área de legales · Encargado de legajo / expediente · Establecer plazos · Informar horarios · Pronta respuesta · Entiendo, comprendo, me pongo en tu lugar · ¿Cómo habías pensado resolver esta deuda? · ¿Sos el único ingreso? ¿Alguien te ayuda? · ¿Cuáles son tus fechas de cobro? · Evitar una instancia posterior más grave · Gestión extrajudicial · Mejorá tu perfil crediticio · Acciones inmediatas · Convenio de conciliación · Vía legal · Revisión jurídica · Departamento de conciliación · Reclamo judicial · Incumplimiento de contrato con NX · Descuento por cancelación · Oferta personalizada · Condición financiera comprometida · Falta de cumplimiento de los términos acordados · Prevenir consecuencias legales de mayor costo · Recuperá tu calificación crediticia · Juicio

## No se puede mencionar

Embargo · Embargo de bienes · Embargo de sueldo · Inhibición de cuentas bancarias · Avisos a empleadores · Avisos a familiares · Notificaciones a terceros · Medidas cautelares · Ministerios, normativas o artículos citados · Policía federal · Fraude · Rebeldía · Estafa · Inhibiciones · Cobro forzoso · Bienes registrables · Solicitud de ejecución · Bloqueo de billeteras virtuales · Inhibición general de bienes · Multa · Afectación de activos · Traba de bienes · Afectación o retención de haberes

Tampoco:

- Frases como «no manifiesta voluntad de pago» o «la falta de respuesta constituye una negativa al pago». No poder pagar no es no querer.
- Usar datos de vehículos, domicilios o bienes propios o de familiares como respuesta a «no tengo dinero».

## Frases sugeridas

- «Estamos para ayudarte a resolver esta situación de la mejor manera…»
- «Podemos encontrar una opción que se adapte a tu momento actual…»
- «Tu deuda con la tarjeta sigue en etapa extrajudicial. Aún es posible evitar acciones más avanzadas de cobro…»
- «Aún podemos evaluar opciones de pago para tu saldo vencido y así evitar que avance a una instancia legal…»
- «¿Cuándo te queda cómodo que charlemos sobre las alternativas para ponerte al día…?»
- «Estamos a tiempo de evitar acciones judiciales. Queremos ayudarte a resolverlo…»
- «Te propongo una llamada corta para contarte tus opciones de pago…»
- «Aprovechá esta bonificación que te ofrecemos y ponete al día con tu deuda…»
- «Tu cuenta fue derivada a nuestro estudio jurídico para iniciar una gestión extrajudicial de cobro…»
- «Registramos un saldo pendiente de pago con tu tarjeta de crédito Naranja X y queremos ayudarte a regularizar de manera simple y con beneficios…»
- «Entendemos que podés estar pasando un momento complejo. Por eso, podemos ofrecerte un plan de cuotas con un pago inicial mínimo…»
- «Te aconsejamos aprovechar esta etapa para resolverlo con las condiciones más flexibles posibles…»
', 8, true, -1
FROM public.categories c WHERE c.slug = 'procesos-operativos'
ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, summary = EXCLUDED.summary, body = EXCLUDED.body,
  reading_minutes = EXCLUDED.reading_minutes, is_required = true, updated_at = now();


-- ---------------------------------------------------------------------
-- 11. Plan del día (Inicio): gestión del día, campañas de Chattigo,
--     mails y gestiones importantes. Lo carga y lo tilda admin/senior;
--     lo ve todo el equipo.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plan_dia (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha       date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Argentina/Cordoba')::date),
  tipo        text NOT NULL DEFAULT 'gestion' CHECK (tipo IN ('gestion','chattigo','mail','importante')),
  cartera     text NOT NULL DEFAULT 'todas',
  hora        time,
  titulo      text NOT NULL CHECK (length(btrim(titulo)) BETWEEN 1 AND 200),
  detalle     text CHECK (detalle IS NULL OR length(detalle) <= 1000),
  hecho       boolean NOT NULL DEFAULT false,
  hecho_at    timestamptz,
  hecho_por   text,
  created_by  uuid DEFAULT auth.uid(),
  autor       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plan_dia_fecha_idx ON public.plan_dia (fecha);
ALTER TABLE public.plan_dia ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plan_dia_read ON public.plan_dia;
CREATE POLICY plan_dia_read ON public.plan_dia FOR SELECT TO authenticated USING (public.is_firm_member());
DROP POLICY IF EXISTS plan_dia_insert ON public.plan_dia;
CREATE POLICY plan_dia_insert ON public.plan_dia FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));
DROP POLICY IF EXISTS plan_dia_update ON public.plan_dia;
CREATE POLICY plan_dia_update ON public.plan_dia FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));
DROP POLICY IF EXISTS plan_dia_delete ON public.plan_dia;
CREATE POLICY plan_dia_delete ON public.plan_dia FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


-- ---------------------------------------------------------------------
-- 12. Encuestas (Novedades): admin/senior las crean; cada integrante
--     responde una vez (puede cambiar su respuesta). Admin/senior ven
--     la lista completa de respuestas; cada gestor ve solo la suya.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.encuestas (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pregunta    text NOT NULL CHECK (length(btrim(pregunta)) BETWEEN 1 AND 300),
  detalle     text CHECK (detalle IS NULL OR length(detalle) <= 1000),
  opciones    text[] NOT NULL CHECK (array_length(opciones, 1) BETWEEN 2 AND 10),
  multiple    boolean NOT NULL DEFAULT false,
  cierra      date,
  cerrada     boolean NOT NULL DEFAULT false,
  created_by  uuid DEFAULT auth.uid(),
  autor       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.encuestas ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.encuesta_respuestas (
  encuesta_id uuid NOT NULL REFERENCES public.encuestas(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL DEFAULT auth.uid(),
  nombre      text,
  opciones    smallint[] NOT NULL CHECK (array_length(opciones, 1) >= 1),
  comentario  text CHECK (comentario IS NULL OR length(comentario) <= 500),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (encuesta_id, user_id)
);
ALTER TABLE public.encuesta_respuestas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS encuestas_read ON public.encuestas;
CREATE POLICY encuestas_read ON public.encuestas FOR SELECT TO authenticated USING (public.is_firm_member());
DROP POLICY IF EXISTS encuestas_write ON public.encuestas;
CREATE POLICY encuestas_write ON public.encuestas FOR ALL TO authenticated
  USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));

-- Respuestas: cada uno ve y escribe la suya; admin/senior ven todas.
DROP POLICY IF EXISTS enc_resp_read ON public.encuesta_respuestas;
CREATE POLICY enc_resp_read ON public.encuesta_respuestas FOR SELECT TO authenticated
  USING (public.is_firm_member() AND (user_id = auth.uid() OR public.can_edit(auth.uid())));
DROP POLICY IF EXISTS enc_resp_insert ON public.encuesta_respuestas;
CREATE POLICY enc_resp_insert ON public.encuesta_respuestas FOR INSERT TO authenticated
  WITH CHECK (public.is_firm_member() AND user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.encuestas e WHERE e.id = encuesta_id AND NOT e.cerrada
                AND (e.cierra IS NULL OR e.cierra >= (now() AT TIME ZONE 'America/Argentina/Cordoba')::date)));
DROP POLICY IF EXISTS enc_resp_update ON public.encuesta_respuestas;
CREATE POLICY enc_resp_update ON public.encuesta_respuestas FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.encuestas e WHERE e.id = encuesta_id AND NOT e.cerrada
                AND (e.cierra IS NULL OR e.cierra >= (now() AT TIME ZONE 'America/Argentina/Cordoba')::date)));
DROP POLICY IF EXISTS enc_resp_delete ON public.encuesta_respuestas;
CREATE POLICY enc_resp_delete ON public.encuesta_respuestas FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.can_edit(auth.uid()));

-- Cantidad de respuestas por encuesta (para que todos vean cuántos respondieron, sin ver quién).
CREATE OR REPLACE FUNCTION public.encuestas_conteo()
RETURNS TABLE (encuesta_id uuid, respuestas bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.encuesta_id, count(*) FROM public.encuesta_respuestas r
  WHERE public.is_firm_member() GROUP BY r.encuesta_id
$$;
REVOKE ALL ON FUNCTION public.encuestas_conteo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.encuestas_conteo() TO authenticated;


-- ---------------------------------------------------------------------
-- 13. Saludos de cumpleaños: cualquier integrante deja su saludo; el
--     cumpleañero ve todos los que recibió; cada autor ve los suyos y
--     admin/senior pueden ver y borrar (moderación).
--     El destinatario se guarda con el id con que aparece en Cumpleaños
--     (ficha del directorio o perfil propio) y se reconoce por usuario,
--     usuario de GM o nombre (mismo criterio que el resto del portal).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cumple_saludos (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  destinatario_id     uuid NOT NULL,
  destinatario_nombre text NOT NULL,
  fecha_cumple        date NOT NULL,
  autor_id            uuid NOT NULL DEFAULT auth.uid(),
  autor_nombre        text,
  mensaje             text NOT NULL CHECK (length(btrim(mensaje)) BETWEEN 1 AND 600),
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cumple_saludos_dest_idx ON public.cumple_saludos (destinatario_id, fecha_cumple);
ALTER TABLE public.cumple_saludos ENABLE ROW LEVEL SECURITY;

-- Ids con los que el usuario actual figura en Cumpleaños (su perfil + sus filas del directorio).
CREATE OR REPLACE FUNCTION public.mis_ids_cumple()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() WHERE auth.uid() IS NOT NULL
  UNION
  SELECT s.id
  FROM public.staff_directory s
  JOIN public.profiles p ON p.id = auth.uid()
  WHERE s.user_id = auth.uid()
     OR (s.gm_username IS NOT NULL AND p.gm_username IS NOT NULL AND lower(s.gm_username) = lower(p.gm_username))
     OR (coalesce(p.full_name, '') <> '' AND public.norm_nombre(s.full_name) = public.norm_nombre(p.full_name))
$$;
REVOKE ALL ON FUNCTION public.mis_ids_cumple() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mis_ids_cumple() TO authenticated;

DROP POLICY IF EXISTS cumple_saludos_read ON public.cumple_saludos;
CREATE POLICY cumple_saludos_read ON public.cumple_saludos FOR SELECT TO authenticated
  USING (public.is_firm_member() AND (
    autor_id = auth.uid()
    OR destinatario_id IN (SELECT public.mis_ids_cumple())
    OR public.can_edit(auth.uid())));
DROP POLICY IF EXISTS cumple_saludos_insert ON public.cumple_saludos;
CREATE POLICY cumple_saludos_insert ON public.cumple_saludos FOR INSERT TO authenticated
  WITH CHECK (public.is_firm_member() AND autor_id = auth.uid());
DROP POLICY IF EXISTS cumple_saludos_update ON public.cumple_saludos;
CREATE POLICY cumple_saludos_update ON public.cumple_saludos FOR UPDATE TO authenticated
  USING (autor_id = auth.uid()) WITH CHECK (autor_id = auth.uid());
DROP POLICY IF EXISTS cumple_saludos_delete ON public.cumple_saludos;
CREATE POLICY cumple_saludos_delete ON public.cumple_saludos FOR DELETE TO authenticated
  USING (autor_id = auth.uid() OR public.can_edit(auth.uid()));

-- Saludos que recibió el usuario actual (para su Inicio), del más reciente al más antiguo.
CREATE OR REPLACE FUNCTION public.mis_saludos_cumple(_desde date DEFAULT ((now() AT TIME ZONE 'America/Argentina/Cordoba')::date - 7))
RETURNS SETOF public.cumple_saludos
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.cumple_saludos
  WHERE public.is_firm_member()
    AND destinatario_id IN (SELECT public.mis_ids_cumple())
    AND fecha_cumple >= _desde
  ORDER BY created_at DESC
$$;
REVOKE ALL ON FUNCTION public.mis_saludos_cumple(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mis_saludos_cumple(date) TO authenticated;


-- ---------------------------------------------------------------------
-- 14. Fotos del equipo: reacciones y comentarios.
--     Todo el equipo reacciona y comenta; cada uno borra lo suyo y
--     admin/senior pueden borrar cualquier comentario (moderación).
--     Se suman a Realtime para que se vean al instante.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gallery_reactions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id   uuid NOT NULL REFERENCES public.gallery_photos(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL DEFAULT auth.uid(),
  emoji      text NOT NULL CHECK (length(emoji) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (photo_id, user_id, emoji)
);
CREATE TABLE IF NOT EXISTS public.gallery_comments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id    uuid NOT NULL REFERENCES public.gallery_photos(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL DEFAULT auth.uid(),
  author_name text,
  body        text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 500),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gallery_reactions_photo_idx ON public.gallery_reactions (photo_id);
CREATE INDEX IF NOT EXISTS gallery_comments_photo_idx ON public.gallery_comments (photo_id, created_at);
GRANT SELECT, INSERT, DELETE ON public.gallery_reactions, public.gallery_comments TO authenticated;
ALTER TABLE public.gallery_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gr_read ON public.gallery_reactions;
CREATE POLICY gr_read ON public.gallery_reactions FOR SELECT TO authenticated USING (public.is_firm_member());
DROP POLICY IF EXISTS gr_insert ON public.gallery_reactions;
CREATE POLICY gr_insert ON public.gallery_reactions FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.is_firm_member());
DROP POLICY IF EXISTS gr_delete ON public.gallery_reactions;
CREATE POLICY gr_delete ON public.gallery_reactions FOR DELETE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS gc_read ON public.gallery_comments;
CREATE POLICY gc_read ON public.gallery_comments FOR SELECT TO authenticated USING (public.is_firm_member());
DROP POLICY IF EXISTS gc_insert ON public.gallery_comments;
CREATE POLICY gc_insert ON public.gallery_comments FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.is_firm_member());
DROP POLICY IF EXISTS gc_delete ON public.gallery_comments;
CREATE POLICY gc_delete ON public.gallery_comments FOR DELETE TO authenticated USING (user_id = auth.uid() OR public.can_edit(auth.uid()));

-- Realtime (si la publicación existe y la tabla todavía no está).
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['gallery_photos', 'gallery_reactions', 'gallery_comments'] LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;


-- ---------------------------------------------------------------------
-- 15. Plan del día: reacciones / «visto» para saber quién lo leyó.
--     clave = id de la novedad (plan_dia) o «envios:AAAA-MM-DD» para los
--     envíos del cronograma de ese día. Cada uno pone o saca la suya.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plan_lecturas (
  clave      text NOT NULL CHECK (length(clave) BETWEEN 1 AND 80),
  user_id    uuid NOT NULL DEFAULT auth.uid(),
  nombre     text,
  emoji      text NOT NULL CHECK (length(emoji) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clave, user_id, emoji)
);
GRANT SELECT, INSERT, DELETE ON public.plan_lecturas TO authenticated;
ALTER TABLE public.plan_lecturas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pl_read ON public.plan_lecturas;
CREATE POLICY pl_read ON public.plan_lecturas FOR SELECT TO authenticated USING (public.is_firm_member());
DROP POLICY IF EXISTS pl_insert ON public.plan_lecturas;
CREATE POLICY pl_insert ON public.plan_lecturas FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.is_firm_member());
DROP POLICY IF EXISTS pl_delete ON public.plan_lecturas;
CREATE POLICY pl_delete ON public.plan_lecturas FOR DELETE TO authenticated USING (user_id = auth.uid());
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'plan_lecturas') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.plan_lecturas;
  END IF;
END $$;


-- ---------------------------------------------------------------------
-- 16. Verificación (debería listar todo en "ok")
-- ---------------------------------------------------------------------
SELECT x.objeto, CASE WHEN x.existe THEN 'ok' ELSE 'FALTA' END AS estado
FROM (VALUES
  ('tabla data_imports',            to_regclass('public.data_imports') IS NOT NULL),
  ('tabla cancelaciones',           to_regclass('public.cancelaciones') IS NOT NULL),
  ('tabla document_assets',         to_regclass('public.document_assets') IS NOT NULL),
  ('carteras 1135, 1142 y 111',     (SELECT count(*) FROM public.carteras WHERE codigo IN ('1135','1142','111')) = 3),
  ('tablero por cartera',           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tablero_cuentas' AND column_name = 'cartera')),
  ('función import_cancelaciones',  to_regprocedure('public.import_cancelaciones(jsonb,boolean,boolean,text,integer)') IS NOT NULL),
  ('función import_tablero',        to_regprocedure('public.import_tablero(text,jsonb,boolean,boolean,text,integer,date)') IS NOT NULL),
  ('función tablero_resumen',       to_regprocedure('public.tablero_resumen()') IS NOT NULL),
  ('cómo vamos del Excel',          EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'carteras' AND column_name = 'vamos_excel')),
  ('objetivo canceladas',           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'carteras' AND column_name = 'obj_canceladas')),
  ('planes de pago del Excel',      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'carteras' AND column_name = 'planes_excel')),
  ('historial del tablero',         to_regclass('public.tablero_historial') IS NOT NULL),
  ('función mi_equipo',             to_regprocedure('public.mi_equipo()') IS NOT NULL),
  ('equipo 111 (Rocío López)',      EXISTS (SELECT 1 FROM public.teams WHERE name = '111')),
  ('lectura obligatoria del protocolo', EXISTS (SELECT 1 FROM public.articles WHERE slug = 'protocolo-tono-naranja-x' AND is_required)),
  ('plan del día',                  to_regclass('public.plan_dia') IS NOT NULL),
  ('encuestas',                     to_regclass('public.encuesta_respuestas') IS NOT NULL AND to_regprocedure('public.encuestas_conteo()') IS NOT NULL),
  ('saludos de cumpleaños',         to_regclass('public.cumple_saludos') IS NOT NULL AND to_regprocedure('public.mis_saludos_cumple(date)') IS NOT NULL),
  ('fotos: reacciones y comentarios', to_regclass('public.gallery_reactions') IS NOT NULL AND to_regclass('public.gallery_comments') IS NOT NULL),
  ('plan del día: quién lo leyó',    to_regclass('public.plan_lecturas') IS NOT NULL),
  ('fichas sin repetir',            NOT EXISTS (SELECT 1 FROM public.staff_directory GROUP BY public.norm_nombre(full_name) HAVING count(*) > 1)),
  ('firmas y logos cargados (5)',   (SELECT count(*) FROM public.document_assets) >= 5)
) AS x(objeto, existe);

-- ---------------------------------------------------------------------
-- 17. Fotos del equipo · Categoría (opcional; no modifica fotos existentes)
-- ---------------------------------------------------------------------

ALTER TABLE public.gallery_photos ADD COLUMN IF NOT EXISTS category text;

-- Solo valores de la lista del portal (o vacío)
ALTER TABLE public.gallery_photos DROP CONSTRAINT IF EXISTS gallery_photos_category_check;
ALTER TABLE public.gallery_photos ADD CONSTRAINT gallery_photos_category_check
  CHECK (category IS NULL OR category IN ('Festejos', 'Equipo', 'Capacitación', 'Oficina', 'Otras'));

-- ---------------------------------------------------------------------
-- 18. Tablero · Nombre del equipo editable (admin/senior)
-- ---------------------------------------------------------------------
-- Nombre a usar cuando el Excel no trae «Equipo de Gestión» (p. ej. la 111)
ALTER TABLE public.carteras ADD COLUMN IF NOT EXISTS equipo_defecto text;

CREATE OR REPLACE FUNCTION public.renombrar_equipo(_cartera text, _de text, _a text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF NOT coalesce(public.can_edit(auth.uid()), false) THEN RAISE EXCEPTION 'Solo admin o senior pueden renombrar equipos'; END IF;
  _a := btrim(coalesce(_a, ''));
  IF _a = '' THEN RAISE EXCEPTION 'El nombre del equipo no puede quedar vacío'; END IF;

  UPDATE public.tablero_cuentas SET equipo = _a
  WHERE cartera = _cartera AND coalesce(nullif(btrim(equipo), ''), 'Sin equipo') = _de;
  GET DIAGNOSTICS n = ROW_COUNT;

  -- Historial: se pasa al nombre nuevo (si ese día ya existe con el nombre nuevo, queda el nuevo)
  DELETE FROM public.tablero_historial h
  WHERE h.cartera = _cartera AND h.equipo = _de
    AND EXISTS (SELECT 1 FROM public.tablero_historial x WHERE x.cartera = _cartera AND x.fecha = h.fecha AND x.equipo = _a);
  UPDATE public.tablero_historial SET equipo = _a WHERE cartera = _cartera AND equipo = _de;

  -- Para las próximas cargas sin equipo en el Excel
  UPDATE public.carteras SET equipo_defecto = _a, updated_at = now()
  WHERE codigo = _cartera AND (_de = 'Sin equipo' OR equipo_defecto = _de);
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.renombrar_equipo(text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.renombrar_equipo(text, text, text) TO authenticated;

-- ---------------------------------------------------------------------
-- 19. Manuales · Capturas de los manuales de sistemas (bucket privado «manuales»)
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 20. Reseñas de Google (las ve todo el equipo; las cargan admin/senior)
-- ---------------------------------------------------------------------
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
