-- =====================================================================
-- Cronograma de envíos en el portal (reemplaza sumar filas en la planilla)
-- Lo cargan y editan admin y senior; lo ve todo el equipo.
-- Se puede correr más de una vez.
-- =====================================================================

-- 1) Tabla
CREATE TABLE IF NOT EXISTS public.envios_cronograma (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha       date NOT NULL,
  ventana     text,                                   -- Alta (cobro) / Media / Baja
  cartera     text,                                   -- 1135 / 1142 / 111 / todas (vacío si es día sin envío)
  padron      text,                                   -- mes del padrón: Oct, Nov, Dic…
  tramo       text,                                   -- N0 / N1 / N2 / N3
  accion      text NOT NULL CHECK (length(btrim(accion)) BETWEEN 1 AND 200),
  canal       text CHECK (canal IS NULL OR canal IN ('whatsapp','mail','api','outlook')),
  plantilla   text,
  franja      text,
  volumen     integer CHECK (volumen IS NULL OR volumen >= 0),
  nota        text CHECK (nota IS NULL OR length(nota) <= 500),
  sin_envio   boolean NOT NULL DEFAULT false,         -- día sin envío Meta (remanente, víspera de finde, etc.)
  origen      text NOT NULL DEFAULT 'portal',         -- 'planilla' = importado de Google Sheets
  autor       text,
  created_by  uuid DEFAULT auth.uid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS envios_cronograma_fecha_idx ON public.envios_cronograma (fecha);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.envios_cronograma TO authenticated;
GRANT ALL ON public.envios_cronograma TO service_role;
ALTER TABLE public.envios_cronograma ENABLE ROW LEVEL SECURITY;

-- 2) Permisos: ve todo el equipo; cargan, editan y borran admin y senior
DROP POLICY IF EXISTS envios_leer ON public.envios_cronograma;
CREATE POLICY envios_leer ON public.envios_cronograma FOR SELECT TO authenticated
  USING (public.is_firm_member());
DROP POLICY IF EXISTS envios_editar ON public.envios_cronograma;
CREATE POLICY envios_editar ON public.envios_cronograma FOR ALL TO authenticated
  USING (coalesce(public.can_edit(auth.uid()), false))
  WITH CHECK (coalesce(public.can_edit(auth.uid()), false));

-- 3) Actualización en vivo (si alguien agrega un envío, los demás lo ven sin recargar)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables
                     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'envios_cronograma') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.envios_cronograma;
  END IF;
END $$;

-- 4) Importar lo que hoy está en la planilla (solo la primera vez)
INSERT INTO public.envios_cronograma
  (fecha, ventana, cartera, padron, tramo, accion, canal, plantilla, franja, volumen, nota, sin_envio, origen, autor)
SELECT v.fecha::date, v.ventana, v.cartera, v.padron, v.tramo, v.accion, v.canal, v.plantilla, v.franja, v.volumen, v.nota, v.sin_envio,
       'planilla', 'Planilla Google Sheets'
FROM (VALUES
('2026-10-26','Alta (cobro)','1135','Oct','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Asignación 1135 Oct. Ya en curso',false),
('2026-10-26','Alta (cobro)','1135','Oct','N1','Aviso pase a estudio','mail','P1 Pase a estudio','9:00',NULL,NULL,false),
('2026-10-27','Alta (cobro)','1135','Oct','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Ya en curso',false),
('2026-10-28','Alta (cobro)','1142','Oct','N1','Hay algo nuevo','whatsapp','Hay algo nuevo','9:00',300,'Ratio 5.6.7.8',false),
('2026-10-28','Alta (cobro)','1135','Oct','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',500,NULL,false),
('2026-10-28','Alta (cobro)','1142','Sep','N2','Plan a medida','whatsapp','Plan a medida','9:00',300,'Ratio 5.6.7.8',false),
('2026-10-29','Alta (cobro)','1135','Oct','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',950,'Ratio 5.6.7.8',false),
('2026-10-30','Alta (cobro)','1135','Oct','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',775,'Ratio 1.2.3.4',false),
('2026-10-30','Alta (cobro)','1142','Oct','N1','Hay algo nuevo','whatsapp','Hay algo nuevo - Positivas','08:00–10:00 en tandas',500,'Ratio 1.2.3.4',false),
('2026-11-02','Alta (cobro)','1135','Sep','N2','Quita total a positivas','whatsapp','P5 Quita total de intereses','08:00–10:00 en tandas',1000,'1er día hábil, máxima liquidez',false),
('2026-11-02','Alta (cobro)','1135','Ago','N3','Padron completo quita total','api','T, pq y hasta 12 cuotas',NULL,NULL,NULL,false),
('2026-11-02','Alta (cobro)','111','Oct','N0','500 negativas','api','Total (pase)',NULL,NULL,NULL,false),
('2026-11-02','Alta (cobro)','1135','Sep','N2','Quita total + 4ta vuelta','mail','P5 Quita total de intereses','9:00',NULL,NULL,false),
('2026-11-02','Alta (cobro)','1135','Oct','N1','Actualiza deuda - Positivas y negativas','whatsapp','Actualiza deuda','08:00–10:00 en tandas',1100,'Ratios 5,6,7,8',false),
('2026-11-02','Alta (cobro)','1142','Sep','N2','Actualiza deuda - Positivas','whatsapp','Actualiza deuda','08:00–10:00 en tandas',700,'Ratios 4,5,6,7,8',false),
('2026-11-03','Alta (cobro)','1135','Sep','N2','4ta vuelta negativas + positivas','whatsapp','P4 4ta vuelta – cambio de estado','19:00–20:00',1500,'Mayor saldo primero; resto (~250) solo mail',false),
('2026-11-03','Alta (cobro)','1135','Oct','N1','Padron completo - aviso plazo','outlook','Total, plazo vencido',NULL,NULL,NULL,false),
('2026-11-03','Alta (cobro)','111','Oct','N0','1500 negativas','api','Total (pase)',NULL,NULL,NULL,false),
('2026-11-04','Alta (cobro)','1142','Nov','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Asignación 1142 Nov (3er hábil)',false),
('2026-11-04','Alta (cobro)','111','Oct','N0','1500 negativas','outlook','Total (pase)',NULL,NULL,NULL,false),
('2026-11-04','Alta (cobro)','1142','Sep','N3','Padron completo quita total','api','T, pq y hasta 12 cuotas',NULL,NULL,NULL,false),
('2026-11-04','Alta (cobro)','1142','Nov','N1','Aviso pase a estudio','mail','P1 Pase a estudio','9:00',NULL,NULL,false),
('2026-11-05','Alta (cobro)','1142','Nov','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,NULL,false),
('2026-11-06','Alta (cobro)','1142','Nov','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Viernes: decanta sábado',false),
('2026-11-10','Alta (cobro)','1142','Nov','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',500,NULL,false),
('2026-11-10','Alta (cobro)','1142','Oct','N2','Quita total a positivas','whatsapp','P5 Quita total de intereses','08:00–10:00 en tandas',1000,NULL,false),
('2026-11-10','Alta (cobro)','1142','Oct','N2','Quita total + 4ta vuelta (solo mail)','mail','P4 4ta vuelta – cambio de estado','9:00',NULL,NULL,false),
('2026-11-11','Media',NULL,NULL,NULL,'Sin envío Meta: atender remanente',NULL,NULL,NULL,NULL,'Día de respuesta',true),
('2026-11-12','Media','1142','Nov','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1500,NULL,false),
('2026-11-13','Media','1142','Nov','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1500,'Viernes: decanta sábado',false),
('2026-11-16','Baja','1142','Nov','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1250,NULL,false),
('2026-11-17','Baja','1135','Oct','N1','Opciones de cancelación','mail','P2 Opciones de cancelación','9:00',NULL,NULL,false),
('2026-11-18','Baja','1135','Oct','N1','V3 negativas','whatsapp','P3 Negativas – gancho nuevo','12:30–13:30',1500,'Franja distinta',false),
('2026-11-18','Baja','1142','Oct','N2','Negativas hasta 12c','api',NULL,NULL,NULL,NULL,false),
('2026-11-18','Baja','1142','Nov','N1','V3 negativas (solo mail)','mail','P3 Negativas – gancho nuevo','9:00',NULL,NULL,false),
('2026-11-19','Baja','1135','Oct','N1','V3 negativas','whatsapp','P3 Negativas – gancho nuevo','19:00–20:00',460,NULL,false),
('2026-11-19','Baja','1135','Sep','N2','Padron completo hasta 18c','api','T, PQ Y CUOTAS',NULL,NULL,NULL,false),
('2026-11-19','Baja','1135','Ago','N3','Aviso gestión judicial','whatsapp','P6 Aviso gestión judicial','08:00–10:00 en tandas',1000,'Última quincena N3, antes del cobro',false),
('2026-11-19','Baja','1135','Ago','N3','Aviso gestión judicial','mail','P6 Aviso gestión judicial','9:00',NULL,NULL,false),
('2026-11-20','Baja',NULL,NULL,NULL,'Sin envío Meta (víspera finde largo)',NULL,NULL,NULL,NULL,NULL,true),
('2026-11-24','Alta (cobro)','1142','Sep','N3','Aviso gestión judicial','whatsapp','P6 Aviso gestión judicial','08:00–10:00 en tandas',900,NULL,false),
('2026-11-24','Alta (cobro)','1142','Sep','N3','Aviso gestión judicial','mail','P6 Aviso gestión judicial','9:00',NULL,NULL,false),
('2026-11-25','Alta (cobro)','1135','Nov','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Asignación 1135 Nov (fecha estimada)',false),
('2026-11-25','Alta (cobro)','1135','Nov','N1','Aviso pase a estudio','mail','P1 Pase a estudio','9:00',NULL,NULL,false),
('2026-11-26','Alta (cobro)','1135','Nov','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,NULL,false),
('2026-11-27','Alta (cobro)','1135','Nov','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',500,'Viernes: decanta sábado',false),
('2026-11-30','Alta (cobro)','1135','Nov','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1500,NULL,false),
('2026-12-01','Alta (cobro)','1135','Oct','N2','Quita total a positivas','whatsapp','P5 Quita total de intereses','08:00–10:00 en tandas',1400,'1er día hábil',false),
('2026-12-01','Alta (cobro)','1135','Oct','N2','Quita total + 4ta vuelta','mail','P5 Quita total de intereses','9:00',NULL,NULL,false),
('2026-12-02','Alta (cobro)','1135','Nov','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',775,NULL,false),
('2026-12-02','Alta (cobro)','1135','Oct','N2','4ta vuelta negativas','whatsapp','P4 4ta vuelta – cambio de estado','19:00–20:00',725,'Solo mayor saldo; resto solo mail',false),
('2026-12-03','Alta (cobro)','1142','Dic','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Asignación 1142 Dic (3er hábil)',false),
('2026-12-03','Alta (cobro)','1142','Dic','N1','Aviso pase a estudio','mail','P1 Pase a estudio','9:00',NULL,NULL,false),
('2026-12-04','Alta (cobro)','111','Dic','N1','Aviso pase a estudio','whatsapp','Ab 111 - con montos','10:00',1500,'primera vuelta.',false),
('2026-12-04','Alta (cobro)',NULL,NULL,NULL,'Sin envío Meta (víspera finde XL)',NULL,NULL,NULL,NULL,NULL,true),
('2026-12-09','Alta (cobro)','1142','Dic','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,NULL,false),
('2026-12-09','Alta (cobro)','111','Dic','N1','Aviso pase a estudio','whatsapp','Ab 111 - con montos','10:00',1500,'primera vuelta.',false),
('2026-12-10','Alta (cobro)','1142','Dic','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,NULL,false),
('2026-12-11','Media','1142','Dic','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',500,'Viernes: decanta sábado',false),
('2026-12-11','Media','111','Dic','N1','Positivas + negativas','whatsapp','Ab 111 - con montos','10:00',1500,NULL,false),
('2026-12-11','Media','1142','Nov','N2','Quita total a positivas','whatsapp','P5 Quita total de intereses','08:00–10:00 en tandas',1000,NULL,false),
('2026-12-11','Media','1142','Nov','N2','Quita total + 4ta vuelta (solo mail)','mail','P4 4ta vuelta – cambio de estado','9:00',NULL,NULL,false),
('2026-12-14','Media','111','Dic','N1','Aviso pase a estudio','whatsapp','Ab 111 - con montos','10:00',1900,'primera vuelta.',false),
('2026-12-14','Media','1142','Nov','N2','Quita total de intereses','whatsapp','Quita total - Ratios 6,7,8','08:00–10:00 en tandas',1500,'si ingresa poco envialos mas luego.',false),
('2026-12-15','Media','1142','Dic','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1500,NULL,false),
('2026-12-15','Baja','1135','Nov','N1','Alerta pp Vencidos','whatsapp','alerta de todos los padrones',NULL,700,NULL,false),
('2026-12-16','Alta (cobro)','1142','Dic','N1','ratios 4 y 5 positivas y negativas','whatsapp','ratios 4 y 5 positivas y negativas','08:00–10:00 en tandas',1500,NULL,false),
('2026-12-16','Alta (cobro)','111','Dic','N1','Aviso pase a estudio + positivas','whatsapp','Ab 111 - con montos','10:00',1900,'primera vuelta.',false),
('2026-12-16','Alta (cobro)','1135','Nov','N1','Ofrecemos capital para cancelar','whatsapp','Cancela por deuda capital n1 y n3','12:00',NULL,NULL,false),
('2026-12-16','Alta (cobro)','1135','Sep','N3','Ofrecemos capital para cancelar','whatsapp','Cancela por deuda capital n1 y n3','12:00',NULL,NULL,false),
('2026-12-17','Alta (cobro)','1142','Dic','N1','V2 negativas Ratio 1/2/3','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1250,NULL,false),
('2026-12-17','Baja','1135','Nov','N1','Negativas cancela capital','whatsapp','Cancela por deuda capital n1 y n3','12:30',1500,NULL,false),
('2026-12-17','Alta (cobro)','1135','Nov','N1','Opciones de cancelación','mail','P2 Opciones de cancelación','9:00',NULL,NULL,false),
('2026-12-18','Alta (cobro)','1142','Dic','N1','V3 negativas (solo mail)','mail','P3 Negativas – gancho nuevo','9:00',NULL,NULL,false),
('2026-12-18','Baja','todas',NULL,NULL,'PP Vencido c/opcion cancelar','whatsapp','Intimacion cuota vencida TODOS LOS ABOG','13:00',642,NULL,false),
('2026-12-18','Alta (cobro)','111','Dic','N1','Aviso pase a estudio','whatsapp','Ab 111 - con montos','10:00',1900,'primera vuelta.',false),
('2026-12-21','Alta (cobro)','1135','Sep','N3','Aviso gestión judicial','whatsapp','P6 Aviso gestión judicial','08:00–10:00 en tandas',1000,NULL,false),
('2026-12-21','Alta (cobro)','111','Dic','N1','Aviso pase a estudio','whatsapp','Ab 111 - con montos','10:00',1900,'primera vuelta.',false),
('2026-12-21','Baja','1135','Sep','N3','Aviso gestión judicial','mail','P6 Aviso gestión judicial','9:00',NULL,NULL,false),
('2026-12-22','Baja','1142','Oct','N3','Aviso gestión judicial','whatsapp','P6 Aviso gestión judicial','08:00–10:00 en tandas',900,NULL,false),
('2026-12-22','Baja','1142','Oct','N3','Aviso gestión judicial','mail','P6 Aviso gestión judicial','9:00',NULL,NULL,false),
('2026-12-24','Baja','1135','Nov','N1','Planes Vencidos','whatsapp','P Acuerdo Caido Cancela Cap','11:30',NULL,NULL,false),
('2026-12-26','Baja','1135','Dic','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Asignación 1135 Dic (fecha estimada)',false),
('2026-12-23','Baja','111','Dic','N1','Positivas ratios altos (7- 8- 9 )','whatsapp','Ab 111 - con montos','10:00',NULL,'Propuesta excepcional',false),
('2026-12-24','Baja',NULL,NULL,NULL,'Sin envío Meta (Nochebuena)',NULL,NULL,NULL,NULL,NULL,true),
('2026-12-28','Alta (cobro)','1135','Dic','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,NULL,false),
('2026-12-28','Alta (cobro)','1142','Nov','N2','Quita total a positivas','whatsapp','P5 Quita total de intereses','09:00–10:00 en tandas',NULL,NULL,false),
('2026-12-29','Alta (cobro)','1142','Oct','N3','Aviso gestion judicial','whatsapp','P6 Aviso gestión judicial',NULL,NULL,NULL,false),
('2026-12-29','Alta (cobro)','1135','Dic','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',500,NULL,false),
('2026-12-29','Alta (cobro)','111','Dic','N1','Aviso pase a estudio','whatsapp','Ab 111 - con montos','10:00',1500,'primera vuelta.',false),
('2026-12-30','Alta (cobro)','1135','Dic','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1500,NULL,false),
('2026-12-30','Alta (cobro)','111','Dic','N1','positivas altas por riego medio y bajo','whatsapp','Ab 111 - con montos','12:30',NULL,'positivas',false),
('2026-12-31','Alta (cobro)',NULL,NULL,NULL,'Sin envío Meta (31/12)',NULL,NULL,NULL,NULL,NULL,true),
('2027-01-04','Alta (cobro)','1135','Nov','N2','Quita total a positivas','whatsapp','P5 Quita total de intereses','08:00–10:00 en tandas',1400,'1er día hábil',false),
('2027-01-04','Alta (cobro)','1135','Nov','N2','Quita total + 4ta vuelta','mail','P5 Quita total de intereses','9:00',NULL,NULL,false),
('2027-01-05','Alta (cobro)','1135','Dic','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',775,NULL,false),
('2027-01-05','Alta (cobro)','1135','Nov','N2','4ta vuelta negativas','whatsapp','P4 4ta vuelta – cambio de estado','19:00–20:00',725,'Solo mayor saldo; resto solo mail',false),
('2027-01-06','Alta (cobro)','1142','Ene','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Asignación 1142 Ene (3er hábil)',false),
('2027-01-06','Alta (cobro)','1142','Ene','N1','Aviso pase a estudio','mail','P1 Pase a estudio','9:00',NULL,NULL,false),
('2027-01-07','Alta (cobro)','1142','Ene','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,NULL,false),
('2027-01-08','Alta (cobro)','1142','Ene','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Viernes: decanta sábado',false),
('2027-01-11','Media','1142','Ene','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',500,NULL,false),
('2027-01-11','Media','1142','Dic','N2','Quita total a positivas','whatsapp','P5 Quita total de intereses','08:00–10:00 en tandas',1000,NULL,false),
('2027-01-11','Media','1142','Dic','N2','Quita total + 4ta vuelta (solo mail)','mail','P4 4ta vuelta – cambio de estado','9:00',NULL,NULL,false),
('2027-01-12','Media',NULL,NULL,NULL,'Sin envío Meta: atender remanente',NULL,NULL,NULL,NULL,'Día de respuesta',true),
('2027-01-13','Media','1142','Ene','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1500,NULL,false),
('2027-01-14','Media','1142','Ene','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1500,NULL,false),
('2027-01-15','Media','1142','Ene','N3','Positivas - ultimo aviso','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1250,'Viernes: decanta sábado',false),
('2027-01-18','Baja','1135','Dic','N1','Opciones de cancelación','mail','P2 Opciones de cancelación','9:00',NULL,NULL,false),
('2027-01-19','Baja','1135','Dic','N1','V3 negativas','whatsapp','P3 Negativas – gancho nuevo','12:30–13:30',1500,NULL,false),
('2027-01-19','Baja','1142','Ene','N1','V3 negativas (solo mail)','mail','P3 Negativas – gancho nuevo','9:00',NULL,NULL,false),
('2027-01-20','Baja','1135','Dic','N1','V3 negativas','whatsapp','P3 Negativas – gancho nuevo','19:00–20:00',460,NULL,false),
('2027-01-20','Baja','1135','Oct','N3','Aviso gestión judicial','whatsapp','P6 Aviso gestión judicial','08:00–10:00 en tandas',1000,NULL,false),
('2027-01-20','Baja','1135','Oct','N3','Aviso gestión judicial','mail','P6 Aviso gestión judicial','9:00',NULL,NULL,false),
('2027-01-21','Baja','1142','Nov','N3','Aviso gestión judicial','whatsapp','P6 Aviso gestión judicial','08:00–10:00 en tandas',900,NULL,false),
('2027-01-21','Baja','1142','Nov','N3','Aviso gestión judicial','mail','P6 Aviso gestión judicial','9:00',NULL,NULL,false),
('2027-01-22','Baja',NULL,NULL,NULL,'Sin envío Meta: atender remanente',NULL,NULL,NULL,NULL,NULL,true),
('2027-01-26','Alta (cobro)','1135','Ene','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,'Asignación 1135 Ene (fecha estimada)',false),
('2027-01-26','Alta (cobro)','1135','Ene','N1','Aviso pase a estudio','mail','P1 Pase a estudio','9:00',NULL,NULL,false),
('2027-01-27','Alta (cobro)','1135','Ene','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',1500,NULL,false),
('2027-01-28','Alta (cobro)','1135','Ene','N1','V1 pase a estudio','whatsapp','P1 Pase a estudio','08:00–10:00 en tandas',500,NULL,false),
('2027-01-29','Alta (cobro)','1135','Ene','N1','V2 negativas','whatsapp','P2 Opciones de cancelación','08:00–10:00 en tandas',1500,'Viernes: decanta sábado',false)
) AS v(fecha, ventana, cartera, padron, tramo, accion, canal, plantilla, franja, volumen, nota, sin_envio)
WHERE NOT EXISTS (SELECT 1 FROM public.envios_cronograma WHERE origen = 'planilla');

-- 5) Verificación
SELECT count(*) AS envios_cargados,
       min(fecha) AS desde, max(fecha) AS hasta
FROM public.envios_cronograma;
