-- =====================================================================
-- Tablero · Nombre del equipo editable (admin/senior)
-- Agrega carteras.equipo_defecto y la función renombrar_equipo.
-- No borra cuentas: solo cambia el nombre del equipo en el tablero.
-- Idempotente. Pegar entero en Supabase → SQL Editor → Run.
-- =====================================================================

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

-- Verificación (debería decir "ok")
SELECT CASE WHEN to_regprocedure('public.renombrar_equipo(text,text,text)') IS NOT NULL
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'carteras' AND column_name = 'equipo_defecto')
  THEN 'ok' ELSE 'FALTA' END AS nombre_de_equipo_editable;
