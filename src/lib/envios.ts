import { supabase } from "@/integrations/supabase/client";

// Cronograma de envíos (tabla envios_cronograma). Reemplaza sumar filas en la planilla de Google Sheets.
// Lo cargan y editan admin y senior; lo ve todo el equipo.

export type EnvioPortal = {
  id: string;
  fecha: string; // AAAA-MM-DD
  ventana: string | null;
  cartera: string | null;
  padron: string | null;
  tramo: string | null;
  accion: string;
  canal: string | null;
  plantilla: string | null;
  franja: string | null;
  volumen: number | null;
  nota: string | null;
  sin_envio: boolean;
  autor: string | null;
};

export type EnvioNuevo = Omit<EnvioPortal, "id" | "autor">;

export const CARTERAS_ENVIO = [
  { v: "1135", l: "1135", color: "bg-orange-500/15 text-orange-800 border-orange-400/60 dark:text-orange-200", punto: "bg-orange-500" },
  { v: "1142", l: "1142", color: "bg-sky-500/15 text-sky-800 border-sky-400/60 dark:text-sky-200", punto: "bg-sky-500" },
  { v: "111", l: "111", color: "bg-emerald-500/15 text-emerald-800 border-emerald-400/60 dark:text-emerald-200", punto: "bg-emerald-500" },
  { v: "todas", l: "Todas", color: "bg-violet-500/15 text-violet-800 border-violet-400/60 dark:text-violet-200", punto: "bg-violet-500" },
] as const;

export const TRAMOS = ["N0", "N1", "N2", "N3"] as const;

export const CANALES = [
  { v: "whatsapp", l: "WhatsApp (Meta)", corto: "WhatsApp" },
  { v: "mail", l: "Mail", corto: "Mail" },
  { v: "api", l: "API", corto: "API" },
  { v: "outlook", l: "Outlook", corto: "Outlook" },
] as const;

export const VENTANAS = ["Alta (cobro)", "Media", "Baja"] as const;

export const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"] as const;

export const estiloCartera = (c: string | null) => CARTERAS_ENVIO.find((x) => x.v === c) ?? null;
export const canalCortoPortal = (c: string | null) => CANALES.find((x) => x.v === c)?.corto ?? (c || "—");

/** Envíos entre dos fechas (inclusive), ordenados por día. */
export const enviosQuery = (desde: string, hasta: string) => ({
  queryKey: ["envios_cronograma", desde, hasta] as const,
  queryFn: async (): Promise<EnvioPortal[]> => {
    const { data, error } = await supabase
      .from("envios_cronograma" as never)
      .select("id, fecha, ventana, cartera, padron, tramo, accion, canal, plantilla, franja, volumen, nota, sin_envio, autor")
      .gte("fecha", desde)
      .lte("fecha", hasta)
      .order("fecha")
      .order("created_at");
    if (error) throw error;
    return (data ?? []) as unknown as EnvioPortal[];
  },
  retry: false,
});

/** Valores ya usados (para sugerir acción, plantilla y franja mientras se escribe). */
export const sugerenciasEnviosQuery = {
  queryKey: ["envios_cronograma", "sugerencias"] as const,
  queryFn: async () => {
    const { data } = await supabase
      .from("envios_cronograma" as never)
      .select("accion, plantilla, franja")
      .order("fecha", { ascending: false })
      .limit(400);
    const filas = (data ?? []) as unknown as { accion: string; plantilla: string | null; franja: string | null }[];
    const uniq = (xs: (string | null)[]) => [...new Set(xs.map((x) => (x ?? "").trim()).filter(Boolean))].slice(0, 60);
    return {
      acciones: uniq(filas.map((f) => f.accion)),
      plantillas: uniq(filas.map((f) => f.plantilla)),
      franjas: uniq(filas.map((f) => f.franja)),
    };
  },
  staleTime: 5 * 60_000,
};

async function miNombre() {
  const { data: u } = await supabase.auth.getUser();
  const uid = u.user?.id;
  if (!uid) return null;
  const { data: p } = await supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle();
  return p?.full_name ?? u.user?.email ?? null;
}

/** Alta de uno o varios días con los mismos datos. */
export async function agregarEnvios(base: EnvioNuevo, fechas: string[]) {
  const autor = await miNombre();
  const filas = fechas.map((fecha) => ({ ...base, fecha, autor }));
  const { error } = await supabase.from("envios_cronograma" as never).insert(filas as never);
  if (error) throw error;
}

export async function editarEnvio(id: string, cambios: EnvioNuevo) {
  const { error } = await supabase
    .from("envios_cronograma" as never)
    .update({ ...cambios, updated_at: new Date().toISOString() } as never)
    .eq("id", id);
  if (error) throw error;
}

export async function borrarEnvio(id: string) {
  const { error } = await supabase.from("envios_cronograma" as never).delete().eq("id", id);
  if (error) throw error;
}
