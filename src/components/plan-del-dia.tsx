import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ClipboardList, Mail, MessageSquare, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { canEdit, myRolesQuery } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Plan del día: novedades simples de la gestión diaria. Lo cargan y lo tildan admin y senior;
// lo ve todo el equipo. Solo muestra el día de hoy; lo anterior queda guardado en la base.

const TIPOS = {
  gestion: { label: "Gestión del día", icon: ClipboardList, tono: "bg-sky-500/15 text-sky-800 dark:text-sky-300" },
  chattigo: { label: "Campaña Chattigo", icon: MessageSquare, tono: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" },
  mail: { label: "Mails", icon: Mail, tono: "bg-violet-500/15 text-violet-800 dark:text-violet-300" },
  importante: { label: "Gestión importante", icon: AlertTriangle, tono: "bg-amber-500/20 text-amber-800 dark:text-amber-300" },
} as const;
type Tipo = keyof typeof TIPOS;
const CARTERAS = [
  { v: "todas", l: "Todo el estudio" },
  { v: "1135", l: "1135 · 1ra vuelta" },
  { v: "1142", l: "1142 · 2da vuelta" },
  { v: "111", l: "111 · 4ta vuelta" },
];

type Item = {
  id: string;
  fecha: string;
  tipo: string;
  cartera: string;
  hora: string | null;
  titulo: string;
  detalle: string | null;
  hecho: boolean;
  hecho_at: string | null;
  hecho_por: string | null;
};

/** Fecha de hoy en Córdoba (AAAA-MM-DD), sin depender de la zona horaria de la PC. */
const hoyCba = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(new Date());
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");

const planQuery = (fecha: string) => ({
  queryKey: ["plan_dia", fecha] as const,
  queryFn: async (): Promise<Item[]> => {
    const { data, error } = await supabase
      .from("plan_dia")
      .select("id, fecha, tipo, cartera, hora, titulo, detalle, hecho, hecho_at, hecho_por")
      .eq("fecha", fecha)
      .order("hora", { ascending: true, nullsFirst: false })
      .order("created_at");
    if (error) throw error;
    return (data ?? []) as Item[];
  },
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
});

async function miNombre() {
  const { data: u } = await supabase.auth.getUser();
  const uid = u.user?.id;
  if (!uid) return null;
  const { data: p } = await supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle();
  return p?.full_name ?? u.user?.email ?? null;
}

export function PlanDelDia() {
  const qc = useQueryClient();
  const hoy = hoyCba();
  const { data: items = [], isError } = useQuery(planQuery(hoy));
  const { data: roles = [] } = useQuery(myRolesQuery);
  const editor = canEdit(roles);
  const [abierto, setAbierto] = useState(false);

  const refrescar = () => qc.invalidateQueries({ queryKey: ["plan_dia"] });
  const hechos = items.filter((i) => i.hecho).length;

  const tildar = async (i: Item) => {
    const hecho = !i.hecho;
    const { error } = await supabase
      .from("plan_dia")
      .update({ hecho, hecho_at: hecho ? new Date().toISOString() : null, hecho_por: hecho ? await miNombre() : null })
      .eq("id", i.id);
    if (error) toast.error("No se pudo actualizar");
    else refrescar();
  };
  const borrar = async (i: Item) => {
    if (!confirm(`¿Borrar «${i.titulo}» del plan?`)) return;
    const { error } = await supabase.from("plan_dia").delete().eq("id", i.id);
    if (error) toast.error("No se pudo borrar");
    else refrescar();
  };

  const fechaTxt = new Date(hoy + "T12:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl">
            <ClipboardList className="size-5 text-primary" aria-hidden /> Plan del día
          </h2>
          <p className="text-sm text-muted-foreground">
            {fechaTxt.charAt(0).toUpperCase() + fechaTxt.slice(1)}
            {items.length > 0 && ` · ${hechos} de ${items.length} hechos`}
          </p>
        </div>
        {editor && !abierto && (
          <Button size="sm" variant="outline" onClick={() => setAbierto(true)}>
            <Plus className="size-4" /> Agregar
          </Button>
        )}
      </div>

      {items.length > 0 && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(hechos / items.length) * 100}%` }} />
        </div>
      )}

      {editor && abierto && <Formulario hoy={hoy} onClose={() => setAbierto(false)} onSaved={refrescar} />}

      <ul className="mt-4 space-y-2">
        {isError && <li className="text-sm text-muted-foreground">No se pudo cargar el plan del día.</li>}
        {!isError && items.length === 0 && (
          <li className="text-sm text-muted-foreground">
            Todavía no hay nada cargado para hoy.{editor ? " Usá «Agregar» para sumar la gestión del día, campañas, mails o gestiones importantes." : ""}
          </li>
        )}
        {items.map((i) => {
          const t = TIPOS[(i.tipo in TIPOS ? i.tipo : "gestion") as Tipo];
          const Icon = t.icon;
          const cartera = CARTERAS.find((c) => c.v === i.cartera)?.l ?? i.cartera;
          return (
            <li key={i.id} className={cn("flex items-start gap-3 rounded-lg border p-3", i.hecho ? "border-border bg-secondary/40" : "border-border")}>
              {editor ? (
                <button
                  onClick={() => tildar(i)}
                  aria-label={i.hecho ? "Marcar como pendiente" : "Marcar como hecho"}
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border transition-colors",
                    i.hecho ? "border-primary bg-primary text-primary-foreground" : "border-input hover:border-primary",
                  )}
                >
                  {i.hecho && <Check className="size-3.5" />}
                </button>
              ) : (
                <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border", i.hecho ? "border-primary bg-primary text-primary-foreground" : "border-input")} aria-label={i.hecho ? "Hecho" : "Pendiente"}>
                  {i.hecho && <Check className="size-3.5" />}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5", t.tono)}>
                    <Icon className="size-3" aria-hidden /> {t.label}
                  </span>
                  <span className="rounded border border-border px-1.5 py-0.5 text-muted-foreground">{cartera}</span>
                  {i.hora && <span className="font-medium text-foreground">{hhmm(i.hora)} h</span>}
                </div>
                <p className={cn("mt-1 font-medium", i.hecho && "text-muted-foreground line-through")}>{i.titulo}</p>
                {i.detalle && <p className="mt-0.5 whitespace-pre-line text-sm text-muted-foreground">{i.detalle}</p>}
                {i.hecho && i.hecho_at && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Hecho {i.hecho_por ? `por ${i.hecho_por} ` : ""}a las {new Date(i.hecho_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                )}
              </div>
              {editor && (
                <button onClick={() => borrar(i)} aria-label="Borrar del plan" className="text-muted-foreground hover:text-foreground">
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Formulario({ hoy, onClose, onSaved }: { hoy: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ fecha: hoy, tipo: "gestion" as Tipo, cartera: "todas", hora: "", titulo: "", detalle: "" });
  const [busy, setBusy] = useState(false);
  const sel = "h-9 rounded-md border border-input bg-background px-3 text-sm";
  const lbl = "flex flex-col gap-1 text-xs text-muted-foreground";

  const guardar = async () => {
    if (!f.titulo.trim()) { toast.error("Escribí qué hay que hacer"); return; }
    setBusy(true);
    const { error } = await supabase.from("plan_dia").insert({
      fecha: f.fecha || hoy,
      tipo: f.tipo,
      cartera: f.cartera,
      hora: f.hora || null,
      titulo: f.titulo.trim(),
      detalle: f.detalle.trim() || null,
      autor: await miNombre(),
    });
    setBusy(false);
    if (error) { toast.error("No se pudo guardar. ¿Ya corriste el SQL del plan del día?"); return; }
    toast.success(f.fecha === hoy ? "Agregado al plan de hoy" : "Agregado al plan de ese día");
    setF({ ...f, hora: "", titulo: "", detalle: "" });
    onSaved();
  };

  return (
    <div className="mt-4 space-y-3 rounded-lg bg-secondary p-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className={lbl}>Tipo
          <select className={sel} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as Tipo })}>
            {(Object.keys(TIPOS) as Tipo[]).map((k) => <option key={k} value={k}>{TIPOS[k].label}</option>)}
          </select>
        </label>
        <label className={lbl}>Cartera
          <select className={sel} value={f.cartera} onChange={(e) => setF({ ...f, cartera: e.target.value })}>
            {CARTERAS.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}
          </select>
        </label>
        <label className={lbl}>Hora (opcional)<Input type="time" value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} /></label>
        <label className={lbl}>Día<Input type="date" min={hoy} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></label>
      </div>
      <label className={lbl}>Qué hay que hacer *
        <Input value={f.titulo} maxLength={200} placeholder="Ej.: Envío campaña Chattigo padrón N2" onChange={(e) => setF({ ...f, titulo: e.target.value })} />
      </label>
      <label className={lbl}>Detalle (opcional)
        <textarea rows={2} maxLength={1000} value={f.detalle} onChange={(e) => setF({ ...f, detalle: e.target.value })}
          placeholder="Plantilla, base, a quién va dirigido…"
          className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground" />
      </label>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onClose}>Cerrar</Button>
        <Button size="sm" onClick={guardar} disabled={busy}>Agregar al plan</Button>
      </div>
    </div>
  );
}
