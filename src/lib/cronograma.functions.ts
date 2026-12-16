import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseCsv } from "@/lib/vacations.functions";

// Planilla «Cronograma de envíos 1135-1142», pestaña «Cronograma».
// Para leerla desde el portal tiene que estar compartida como «Cualquier persona con el enlace: lector».
export const CRONOGRAMA_SHEET_ID = "1hXe1Vnh2WRqQTX0AusJH1LidBWx2BM0hYSofX0R6Hss";
const CRONOGRAMA_GID = "121028645";
const CSV_URL = `https://docs.google.com/spreadsheets/d/${CRONOGRAMA_SHEET_ID}/export?format=csv&gid=${CRONOGRAMA_GID}`;

export type Envio = {
  fecha: string; // AAAA-MM-DD
  cartera: string;
  padron: string;
  tramo: string;
  accion: string;
  canal: string;
  plantilla: string;
  franja: string;
  volumen: string;
  nota: string;
};

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (s: string) => {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${pad(+m[2]!)}-${pad(+m[1]!)}` : null;
};

/** Envíos del cronograma entre dos fechas (inclusive). */
export const enviosCronograma = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { desde: string; hasta: string }) => d)
  .handler(async ({ context, data }) => {
    const { data: miembro } = await context.supabase.rpc("is_firm_member");
    if (!miembro) throw new Error("No autorizado");
    const res = await fetch(CSV_URL, { redirect: "follow" });
    const text = res.ok ? await res.text() : "";
    if (!res.ok || text.trimStart().startsWith("<")) {
      throw new Error("No se pudo leer el cronograma. Revisá que esté compartido con el enlace.");
    }
    const filas = parseCsv(text);
    const enc = (filas[0] ?? []).map((h) => h.trim().toLowerCase());
    const col = (n: string) => enc.findIndex((h) => h.startsWith(n));
    const c = {
      fecha: col("fecha"), cartera: col("cartera"), padron: col("padr"), tramo: col("tramo"), accion: col("acci"),
      canal: col("canal"), plantilla: col("plantilla"), franja: col("franja"), volumen: col("vol"), nota: col("nota"),
    };
    const v = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
    const out: Envio[] = [];
    for (const r of filas.slice(1)) {
      const f = iso(v(r, c.fecha));
      if (!f || f < data.desde || f > data.hasta) continue;
      out.push({
        fecha: f, cartera: v(r, c.cartera), padron: v(r, c.padron), tramo: v(r, c.tramo), accion: v(r, c.accion),
        canal: v(r, c.canal), plantilla: v(r, c.plantilla), franja: v(r, c.franja), volumen: v(r, c.volumen), nota: v(r, c.nota),
      });
    }
    return out;
  });
