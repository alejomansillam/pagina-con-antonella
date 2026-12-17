-- =====================================================================
-- Tablero · Planes de pago desde «Refinanciaciones Activas» del Excel
-- Idempotente: se puede correr más de una vez. No borra datos.
-- (Ya está incluido en portal-documentos-tablero.sql, secciones 4, 5b y 7.)
-- Pegar entero en Supabase → SQL Editor → Run.
-- =====================================================================

-- 1. Columna con los planes cargados a mano en el Excel, por equipo y total
ALTER TABLE public.carteras ADD COLUMN IF NOT EXISTS planes_excel jsonb;

-- 2. Foto diaria (historial): usa esos planes cuando están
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

-- 3. Resumen del tablero (total y por equipo): usa esos planes cuando están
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

-- 4. Verificación (debería decir "ok")
SELECT CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'carteras' AND column_name = 'planes_excel')
  AND to_regprocedure('public.tablero_resumen()') IS NOT NULL THEN 'ok' ELSE 'FALTA' END AS planes_de_pago_del_excel;
