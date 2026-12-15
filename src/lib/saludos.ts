import { supabase } from "@/integrations/supabase/client";

export type Saludo = {
  id: string;
  destinatario_id: string;
  destinatario_nombre: string;
  fecha_cumple: string;
  autor_id: string;
  autor_nombre: string | null;
  mensaje: string;
  created_at: string;
};

/** Fecha de hoy en Córdoba (AAAA-MM-DD). */
export const hoyCba = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(new Date());

/** Saludos que dejé hoy (para mostrar «ya lo saludaste»). */
export const misSaludosHoyQuery = {
  queryKey: ["cumple_saludos", "enviados", hoyCba()] as const,
  queryFn: async (): Promise<Saludo[]> => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return [];
    const { data, error } = await supabase
      .from("cumple_saludos")
      .select("*")
      .eq("autor_id", u.user.id)
      .eq("fecha_cumple", hoyCba());
    if (error) return [];
    return (data ?? []) as Saludo[];
  },
};

/** Saludos que recibí en mi último cumpleaños (últimos 7 días), del más reciente al más antiguo. */
export const saludosRecibidosQuery = {
  queryKey: ["cumple_saludos", "recibidos"] as const,
  queryFn: async (): Promise<Saludo[]> => {
    const { data, error } = await supabase.rpc("mis_saludos_cumple");
    if (error) return [];
    return (data ?? []) as Saludo[];
  },
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
};

export async function enviarSaludo(dest: { id: string; nombre: string }, mensaje: string) {
  const { data: u } = await supabase.auth.getUser();
  const uid = u.user?.id;
  if (!uid) throw new Error("Iniciá sesión de nuevo.");
  const { data: p } = await supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle();
  const { error } = await supabase.from("cumple_saludos").insert({
    destinatario_id: dest.id,
    destinatario_nombre: dest.nombre,
    fecha_cumple: hoyCba(),
    autor_nombre: p?.full_name ?? u.user?.email ?? null,
    mensaje: mensaje.trim(),
  });
  if (error) throw error;
}
