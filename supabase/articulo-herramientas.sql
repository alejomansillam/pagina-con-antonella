-- ============================================================
-- Herramientas del estudio
--   · Quita «Cómo solicitar permisos y herramientas nuevas» (Proceso + Principio de mínimo privilegio)
--   · Reemplaza «Uso previsto» por las herramientas reales del estudio
-- Se puede correr más de una vez.
-- ============================================================

-- 1) Vista previa: artículos que se van a tocar
SELECT slug, title,
       body ILIKE '%solicitar permisos%' AS tiene_permisos,
       body ILIKE '%uso previsto%'       AS tiene_uso_previsto
FROM public.articles
WHERE title ILIKE '%solicitar permisos%'
   OR body  ILIKE '%solicitar permisos%'
   OR body  ILIKE '%mínimo privilegio%'
   OR body  ILIKE '%uso previsto%';

-- 2) Si «Cómo solicitar permisos y herramientas nuevas» es un artículo propio, se borra
DELETE FROM public.articles
WHERE title ILIKE '%solicitar permisos%';

-- 3) Si es una sección dentro de otro artículo, se quita esa sección (desde su título hasta «...se retiran.»)
UPDATE public.articles
SET body = regexp_replace(body, '(^|\n)[^\n]*solicitar permisos.*?se retiran\.[^\n]*', '\1', 'i'),
    updated_at = now()
WHERE body ILIKE '%solicitar permisos%' AND body ILIKE '%se retiran.%';

-- Por si quedó suelta la parte de «Principio de mínimo privilegio»
UPDATE public.articles
SET body = regexp_replace(body, '(^|\n)[^\n]*m[ií]nimo privilegio.*?se retiran\.[^\n]*', '\1', 'i'),
    updated_at = now()
WHERE body ~* 'm[ií]nimo privilegio' AND body ILIKE '%se retiran.%';

-- 4) Reemplazar «Uso previsto» (desde su título hasta «...muévelo a un documento.»)
UPDATE public.articles
SET body = regexp_replace(
      body,
      '(^|\n)[^\n]*Uso previsto.*?mu[eé]velo a un documento\.[^\n]*',
      E'\\1## Uso previsto\n\n'
      '- **Portal del Estudio:** avisos, plan del día, tablero diario, padrones, planes de pago, plantillas, manuales y capacitación. Lo que todo el equipo tiene que saber está acá.\n'
      '- **Gestión de Mora:** registro de cada gestión (General, Mailing/Telemora y Económicos).\n'
      '- **Abogados Naranja X:** consulta de cuenta, liquidación, refinanciaciones y pagos.\n'
      '- **Chattigo:** conversaciones de WhatsApp con los clientes.\n'
      '- **MicroSIP:** llamadas salientes desde tu puesto.\n'
      '- **Drive de Carga de Transferencias:** asiento de cada comprobante recibido (DNI, fecha, monto y gestor).\n'
      '- **Tableros de Control en Excel:** medición diaria del recupero y la productividad.\n'
      '- **Chat interno del portal:** coordinación del día a día con tu equipo.\n\n'
      'Si algo importante quedó solo en un chat, avisale a tu senior para que lo publique como aviso en el portal.',
      'i'),
    updated_at = now()
WHERE body ~* 'mu[eé]velo a un documento' AND body ILIKE '%uso previsto%';

-- 5) Limpieza: saltos de línea de más que hayan quedado
UPDATE public.articles
SET body = btrim(regexp_replace(body, '\n{3,}', E'\n\n', 'g'), E'\n')
WHERE body ~ '\n{3,}' AND (body ILIKE '%## Uso previsto%');
