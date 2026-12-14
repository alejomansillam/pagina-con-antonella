import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Pencil, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { syncVacationsFromDrive, vacacionesEnVivo } from "@/lib/vacations.functions";
import * as XLSX from "xlsx";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { canEdit, myRolesQuery } from "@/lib/roles";
import { MONTHS, collectBirthdays, fichaQuery, normNombre, staffDirectoryQuery } from "@/lib/staff";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { announcementFromEvent, fmtTime, validateEvent } from "@/lib/calendar-events";
import { HOLIDAYS } from "@/lib/feriados";

export const Route = createFileRoute("/_authenticated/calendario")({
  head: () => ({
    meta: [
      { title: "Calendario y Vacaciones — Mansilla Garzón & Asoc." },
      { name: "description", content: "Almanaque del estudio con feriados, cumpleaños del equipo y vacaciones de los gestores." },
      { property: "og:title", content: "Calendario y Vacaciones" },
      { property: "og:description", content: "Feriados, cumpleaños y cronograma de vacaciones del estudio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: z.object({ fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
  component: Calendario,
});


type Vac = { id: string; person_name: string; start_date: string; end_date: string; status: string; note: string | null; priority: string | null; team: string | null; source?: string | null };

const vacQuery = {
  queryKey: ["vacations"] as const,
  queryFn: async (): Promise<Vac[]> => {
    const { data, error } = await supabase.from("vacations").select("id, person_name, start_date, end_date, status, note, priority, team, source").order("start_date");
    if (error) throw error;
    return (data ?? []) as Vac[];
  },
};

type CalEvent = { id: string; event_date: string; end_date: string | null; start_time: string | null; title: string; kind: string; note: string | null; announcement_id: string | null };
const KINDS = [
  { v: "reunion", l: "Reunión", i: "👥" },
  { v: "capacitacion", l: "Capacitación", i: "🎓" },
  { v: "cierre", l: "Cierre", i: "📊" },
  { v: "social", l: "Evento social", i: "🥂" },
  { v: "feriado", l: "Feriado", i: "🇦🇷" },
  { v: "cumpleanos", l: "Cumpleaños", i: "🎂" },
  { v: "otro", l: "Otro", i: "📌" },
] as const;
const KIND_ICON: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.v, k.i]));
const eventsQuery = {
  queryKey: ["calendar_events"] as const,
  queryFn: async (): Promise<CalEvent[]> => {
    const { data, error } = await supabase.from("calendar_events").select("id, event_date, end_date, start_time, title, kind, note, announcement_id").order("event_date");
    if (error) throw error;
    return (data ?? []) as CalEvent[];
  },
};
const when = (e: CalEvent) =>
  `${e.start_time ? `${fmtTime(e.start_time)} hs` : ""}${e.end_date && e.end_date !== e.event_date ? `${e.start_time ? " · " : ""}hasta ${fmt(e.end_date)}` : ""}`;

async function removeEvent(e: CalEvent) {
  if (e.announcement_id) {
    const { error } = await supabase.from("announcements").delete().eq("id", e.announcement_id);
    if (error) return error;
  }
  const { error } = await supabase.from("calendar_events").delete().eq("id", e.id);
  return error;
}

function EventForm({ initial, onDone }: { initial?: Partial<CalEvent> | undefined; onDone: () => void }) {
  const [f, setF] = useState({
    event_date: initial?.event_date ?? "",
    end_date: initial?.end_date ?? "",
    start_time: fmtTime(initial?.start_time),
    title: initial?.title ?? "",
    kind: initial?.kind ?? "reunion",
    note: initial?.note ?? "",
  });
  const [publish, setPublish] = useState(!!initial?.announcement_id);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const row = { ...f, title: f.title.trim(), note: f.note.trim() || null, end_date: f.end_date || null, start_time: f.start_time || null };
    const err = validateEvent(row);
    if (err) { toast.error(err); return; }
    setBusy(true);
    try {
      let annId = initial?.announcement_id ?? null;
      const ann = announcementFromEvent(row);
      if (publish && annId) {
        const { error } = await supabase.from("announcements").update({ title: ann.title, body: ann.body }).eq("id", annId);
        if (error) throw error;
      } else if (publish && !annId) {
        const { data: u } = await supabase.auth.getUser();
        const uid = u.user!.id;
        const { data: p } = await supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle();
        const { data, error } = await supabase.from("announcements")
          .insert({ ...ann, author_id: uid, author_name: p?.full_name ?? null }).select("id").single();
        if (error) throw error;
        annId = data.id;
      } else if (!publish && annId) {
        const { error } = await supabase.from("announcements").delete().eq("id", annId);
        if (error) throw error;
        annId = null;
      }
      const full = { ...row, announcement_id: annId };
      const { error } = initial?.id
        ? await supabase.from("calendar_events").update(full).eq("id", initial.id)
        : await supabase.from("calendar_events").insert(full);
      if (error) throw error;
      toast.success(initial?.id ? "Evento actualizado" : "Evento agregado");
      setF({ event_date: "", end_date: "", start_time: "", title: "", kind: "reunion", note: "" });
      setPublish(false);
      qcRef?.invalidateQueries({ queryKey: ["announcements"] });
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar el evento");
    } finally { setBusy(false); }
  };
  const qcRef = useQueryClient();
  const lbl = "flex flex-col gap-1 text-xs text-muted-foreground";
  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6" aria-labelledby="event-form-title">
      <h2 id="event-form-title" className="mb-3 font-display text-xl">{initial?.id ? "Editar evento" : "Agregar evento"}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={lbl}>Fecha *<Input type="date" required value={f.event_date} onChange={(e) => setF({ ...f, event_date: e.target.value })} aria-label="Fecha de inicio" /></label>
        <label className={lbl}>Fecha de fin (opcional)<Input type="date" min={f.event_date || undefined} value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} aria-label="Fecha de fin" /></label>
        <label className={lbl}>Hora (opcional)<Input type="time" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} aria-label="Hora de inicio" /></label>
        <label className={lbl}>Tipo
          <select
            value={f.kind}
            onChange={(e) => setF({ ...f, kind: e.target.value })}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Tipo de evento"
          >
            {KINDS.map((k) => <option key={k.v} value={k.v}>{k.i} {k.l}</option>)}
          </select>
        </label>
        <label className={lbl}>Título *<Input placeholder="Ej. Reunión de equipo" value={f.title} maxLength={150} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Título del evento" /></label>
        <label className={lbl}>Nota (opcional)<Input placeholder="Lugar, link o detalle" value={f.note} maxLength={500} onChange={(e) => setF({ ...f, note: e.target.value })} aria-label="Nota del evento" /></label>
      </div>
      <label className="mt-4 flex items-center gap-3 text-sm">
        <Switch checked={publish} onCheckedChange={setPublish} aria-label="Publicar como novedad en el Inicio" />
        Publicar como novedad en el Inicio
      </label>
      <div className="mt-3 flex gap-2">
        <Button onClick={save} disabled={busy}><Plus className="h-4 w-4" /> {initial?.id ? "Guardar cambios" : "Agregar"}</Button>
        {initial?.id && <Button variant="ghost" onClick={onDone}>Cancelar</Button>}
      </div>
    </section>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const fmt = (s: string) => s.split("-").reverse().join("/");
const WEEK = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

type Tipo = "feriado" | "cumple" | "vacaciones" | "evento";
type Item = { tipo: Tipo; titulo: string; corto: string; detalle?: string | undefined; ev?: CalEvent };
const ETIQUETA: Record<Tipo, string> = { feriado: "Feriado", cumple: "Cumpleaños", vacaciones: "Vacaciones", evento: "Evento" };
const TONO: Record<Tipo, string> = {
  feriado: "bg-rose-500/15 text-rose-800 dark:text-rose-300",
  cumple: "bg-pink-500/15 text-pink-800 dark:text-pink-300",
  vacaciones: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  evento: "bg-violet-500/15 text-violet-800 dark:text-violet-300",
};
/** Nombre de pila: «Pérez, Ana María» → Ana; «Ana Pérez» → Ana. */
const pila = (n: string) => {
  const base = n.includes(",") ? (n.split(",")[1] ?? n) : n;
  return base.trim().split(/\s+/)[0] || n;
};
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const aFecha = (k: string) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
const fechaLarga = (k: string) => { const t = aFecha(k).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" }); return t.charAt(0).toUpperCase() + t.slice(1); };
const diaCorto = (k: string) => { const d = aFecha(k); return `${DIAS[d.getDay()]} ${d.getDate()}`; };

function toIso(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return iso(v.getFullYear(), v.getMonth(), v.getDate());
  if (typeof v === "number") { const d = XLSX.SSF.parse_date_code(v); return d ? iso(d.y, d.m - 1, d.d) : null; }
  if (typeof v === "string") {
    const m = v.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (m) { const [, dd = "1", mm = "1", yy = "0"] = m; const y = yy.length === 2 ? 2000 + +yy : +yy; return iso(y, +mm - 1, +dd); }
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  }
  return null;
}

function Calendario() {
  const qc = useQueryClient();
  const { data: roles = [] } = useQuery(myRolesQuery);
  const editor = canEdit(roles);
  const { data: vacsDb = [] } = useQuery(vacQuery);
  const { data: staff = [] } = useQuery(staffDirectoryQuery);
  const { data: ficha = null } = useQuery(fichaQuery);
  const leerVacaciones = useServerFn(vacacionesEnVivo);
  const { data: vivo, isError: vivoError } = useQuery({
    queryKey: ["vacaciones_en_vivo"],
    queryFn: () => leerVacaciones(),
    staleTime: 10 * 60_000,
    retry: false,
  });
  // Vacaciones: la planilla de Drive en vivo (igual que Novedades) + lo cargado a mano.
  // Si la planilla no responde, se usa lo último sincronizado en la base.
  const vacs = useMemo<Vac[]>(() => {
    const manual = vacsDb.filter((v) => v.source !== "drive");
    const drive: Vac[] = vivo && !vivoError
      ? vivo.map((v, i) => ({ id: `drive-${i}`, person_name: v.person_name, start_date: v.start_date, end_date: v.end_date, status: v.status, note: null, priority: null, team: v.team, source: "drive" }))
      : vacsDb.filter((v) => v.source === "drive");
    const seen = new Set<string>();
    return [...drive, ...manual]
      .filter((v) => { const k = `${normNombre(v.person_name)}|${v.start_date}|${v.end_date}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => a.start_date.localeCompare(b.start_date));
  }, [vacsDb, vivo, vivoError]);
  // Cumpleaños sin duplicados (misma persona cargada dos veces en el directorio).
  const cumples = useMemo(() => {
    const seen = new Set<string>();
    return collectBirthdays(staff, ficha).filter((b) => { const k = `${normNombre(b.name)}|${b.day}|${b.month}`; if (seen.has(k)) return false; seen.add(k); return true; });
  }, [staff, ficha]);
  const now = new Date();
  const { fecha } = Route.useSearch();
  const [y, setY] = useState(fecha ? +fecha.slice(0, 4) : now.getFullYear());
  const [m, setM] = useState(fecha ? +fecha.slice(5, 7) - 1 : now.getMonth());
  const [sel, setSel] = useState<string | null>(fecha ?? null);
  const [editing, setEditing] = useState<CalEvent | null>(null);
  useEffect(() => {
    if (!fecha) return;
    setY(+fecha.slice(0, 4));
    setM(+fecha.slice(5, 7) - 1);
    setSel(fecha);
  }, [fecha]);
  const { data: customEvents = [] } = useQuery(eventsQuery);

  const days = useMemo(() => {
    const first = (new Date(y, m, 1).getDay() + 6) % 7;
    const n = new Date(y, m + 1, 0).getDate();
    return [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => i + 1)];
  }, [y, m]);

  // Eventos de una fecha cualquiera (no depende del mes que se está mirando).
  const eventsFor = (key: string) => {
    const d = +key.slice(8, 10), mo = +key.slice(5, 7);
    const custom = customEvents.filter((e) => e.event_date <= key && (e.end_date ?? e.event_date) >= key && e.kind !== "cumpleanos");
    const feriadoManual = customEvents.find((e) => e.kind === "feriado" && e.event_date <= key && (e.end_date ?? e.event_date) >= key);
    return {
      key,
      holiday: HOLIDAYS[key] ?? feriadoManual?.title,
      bdays: cumples.filter((b) => b.day === d && b.month === mo).map((b) => b.name),
      vac: vacs.filter((v) => v.start_date <= key && v.end_date >= key),
      custom: custom.filter((e) => e.kind !== "feriado"),
    };
  };

  const move = (delta: number) => {
    const d = new Date(y, m + delta, 1);
    setY(d.getFullYear()); setM(d.getMonth()); setSel(null);
  };

  const today = iso(now.getFullYear(), now.getMonth(), now.getDate());
  const selKey = sel ?? today;

  /** Todo lo de una fecha como etiquetas: feriado, cumpleaños, vacaciones y eventos. */
  const itemsFor = (key: string): Item[] => {
    const ev = eventsFor(key);
    return [
      ...(ev.holiday ? [{ tipo: "feriado" as const, titulo: ev.holiday, corto: ev.holiday }] : []),
      ...ev.bdays.map((b) => ({ tipo: "cumple" as const, titulo: `Cumpleaños de ${b}`, corto: `🎂 ${pila(b)}` })),
      ...ev.vac.map((v) => ({
        tipo: "vacaciones" as const,
        titulo: v.person_name,
        corto: pila(v.person_name),
        detalle: `Vacaciones del ${fmt(v.start_date)} al ${fmt(v.end_date)}${v.note ? ` · ${v.note}` : ""}`,
      })),
      ...ev.custom.map((e) => ({
        tipo: "evento" as const,
        titulo: `${KIND_ICON[e.kind] ?? "📌"} ${e.title}`,
        corto: `${e.start_time ? fmtTime(e.start_time) + " " : ""}${e.title}`,
        detalle: [when(e), e.note].filter(Boolean).join(" · ") || undefined,
        ev: e,
      })),
    ];
  };
  const selItems = itemsFor(selKey);

  // Próximos 30 días: el comienzo de cada cosa (no repite vacaciones día por día).
  const proximos: { fecha: string; tipo: Tipo; titulo: string }[] = [];
  {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    for (let i = 0; i <= 30 && proximos.length < 12; i++) {
      const dt = new Date(base); dt.setDate(base.getDate() + i);
      const key = iso(dt.getFullYear(), dt.getMonth(), dt.getDate());
      for (const x of itemsFor(key)) {
        if (x.tipo === "vacaciones") {
          const v = vacs.find((q) => q.person_name === x.titulo && q.start_date <= key && q.end_date >= key);
          if (v && v.start_date !== key && i > 0) continue;
          proximos.push({ fecha: key, tipo: x.tipo, titulo: `${x.corto}, hasta el ${fmt(v?.end_date ?? key)}` });
        } else if (x.tipo === "evento" && x.ev && x.ev.event_date !== key && i > 0) {
          continue;
        } else proximos.push({ fecha: key, tipo: x.tipo, titulo: x.titulo });
      }
    }
  }

  return (
    <div className="space-y-8">
      <header>
        <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Equipo</p>
        <h1 className="font-display text-3xl">Calendario y Vacaciones</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Feriados, cumpleaños del equipo y vacaciones de los gestores. {editor ? "Como Admin/Senior podés cargar y editar vacaciones abajo." : "Vista de consulta."}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => move(-1)} aria-label="Mes anterior"><ChevronLeft className="h-4 w-4" /></Button>
              <h2 className="min-w-44 text-center font-display text-xl">{MONTHS[m]} {y}</h2>
              <Button variant="outline" size="icon" onClick={() => move(1)} aria-label="Mes siguiente"><ChevronRight className="h-4 w-4" /></Button>
              <Button variant="ghost" size="sm" onClick={() => { setY(now.getFullYear()); setM(now.getMonth()); setSel(today); }}>Hoy</Button>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(["feriado", "cumple", "vacaciones", "evento"] as const).map((t) => (
                <span key={t} className={cn("rounded px-1.5 py-0.5", TONO[t])}>{ETIQUETA[t]}</span>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] uppercase tracking-wider text-muted-foreground">
            {WEEK.map((w) => <div key={w} className="py-1">{w}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((d, i) => {
              if (!d) return <div key={i} />;
              const key = iso(y, m, d);
              const todos = itemsFor(key);
              // Vacaciones agrupadas en una sola etiqueta con todos los nombres, para que se lean juntas.
              const enVac = todos.filter((x) => x.tipo === "vacaciones");
              const items = [
                ...todos.filter((x) => x.tipo !== "vacaciones"),
                ...(enVac.length ? [{ tipo: "vacaciones" as const, titulo: enVac.map((x) => x.titulo).join(", "), corto: enVac.map((x) => x.corto).join(" · "), grupo: enVac.length }] : []),
              ];
              const finde = i % 7 >= 5;
              return (
                <button
                  key={i}
                  onClick={() => setSel(key)}
                  aria-label={`${d} de ${MONTHS[m]}${items.length ? `: ${items.map((x) => x.titulo).join(", ")}` : ""}`}
                  className={cn(
                    "flex min-h-24 flex-col items-stretch gap-0.5 rounded-md border p-1.5 text-left text-xs transition-colors hover:bg-secondary",
                    finde ? "border-border/60 bg-secondary/30" : "border-border",
                    sel === key && "border-primary bg-primary/5",
                  )}
                >
                  <span className={cn("flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold", key === today && "bg-primary text-primary-foreground")}>{d}</span>
                  <span className="flex flex-col gap-0.5">
                    {items.slice(0, 3).map((x, j) =>
                      "grupo" in x ? (
                        <span key={j} title={`De vacaciones: ${x.titulo}`} className={cn("rounded px-1 py-0.5 text-[11px] leading-snug", TONO.vacaciones)}>
                          <span className="block font-semibold">{x.grupo > 1 ? `Vacaciones · ${x.grupo}` : "Vacaciones"}</span>
                          {x.corto.split(" · ").map((n) => <span key={n} className="block truncate">{n}</span>)}
                        </span>
                      ) : (
                        <span key={j} title={x.titulo} className={cn("truncate rounded px-1 py-px text-[11px] leading-tight", TONO[x.tipo])}>{x.corto}</span>
                      ),
                    )}
                    {items.length > 3 && <span className="px-1 text-[11px] text-muted-foreground">+{items.length - 3} más</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <aside className="space-y-4">
          <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{selKey === today ? "Hoy" : "Día elegido"}</p>
            <h3 className="font-display text-lg">{fechaLarga(selKey)}</h3>
            <ul className="mt-3 space-y-2">
              {selItems.length === 0 && <li className="text-sm text-muted-foreground">Sin eventos.</li>}
              {selItems.map((x, j) => (
                <li key={j} className="flex items-start justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <span className={cn("mr-1.5 rounded px-1.5 py-0.5 text-[11px]", TONO[x.tipo])}>{ETIQUETA[x.tipo]}</span>
                    <span className="font-medium">{x.titulo}</span>
                    {x.detalle && <p className="mt-0.5 text-xs text-muted-foreground">{x.detalle}</p>}
                  </div>
                  {editor && x.ev && (
                    <span className="flex shrink-0">
                      <Button variant="ghost" size="sm" aria-label="Editar evento" onClick={() => setEditing(x.ev!)}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="sm" aria-label="Eliminar evento" onClick={async () => {
                        const e = x.ev!;
                        if (!confirm(`¿Eliminar «${e.title}»?`)) return;
                        const error = await removeEvent(e);
                        if (error) { toast.error(error.message); return; }
                        toast.success("Evento eliminado");
                        qc.invalidateQueries({ queryKey: ["calendar_events"] });
                        qc.invalidateQueries({ queryKey: ["announcements"] });
                      }}><Trash2 className="h-4 w-4" /></Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <h3 className="font-display text-lg">Próximos 30 días</h3>
            <ul className="mt-2 divide-y divide-border">
              {proximos.length === 0 && <li className="py-2 text-sm text-muted-foreground">Nada programado.</li>}
              {proximos.map((p, j) => (
                <li key={j}>
                  <button
                    className="flex w-full items-start gap-3 py-2 text-left text-sm hover:bg-secondary/50"
                    onClick={() => { setY(+p.fecha.slice(0, 4)); setM(+p.fecha.slice(5, 7) - 1); setSel(p.fecha); }}
                  >
                    <span className="w-12 shrink-0 text-xs text-muted-foreground">{diaCorto(p.fecha)}</span>
                    <span className="min-w-0">
                      <span className={cn("mr-1.5 rounded px-1.5 py-0.5 text-[11px]", TONO[p.tipo])}>{ETIQUETA[p.tipo]}</span>
                      {p.titulo}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      {editor && (
        <EventForm
          key={sel ? `new-${sel}` : "new"}
          initial={sel ? { event_date: sel } : undefined}
          onDone={() => qc.invalidateQueries({ queryKey: ["calendar_events"] })}
        />
      )}

      {/* Edición de un evento en ventana, para no tener que bajar hasta el formulario. */}
      <Dialog open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent className="max-w-3xl p-0">
          <DialogTitle className="sr-only">Editar evento</DialogTitle>
          {editing && (
            <EventForm
              key={editing.id}
              initial={editing}
              onDone={() => { setEditing(null); qc.invalidateQueries({ queryKey: ["calendar_events"] }); }}
            />
          )}
        </DialogContent>
      </Dialog>

      {editor && <VacationAdmin onChange={() => qc.invalidateQueries({ queryKey: ["vacations"] })} />}

      <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
        <h2 className="mb-3 font-display text-xl">Cronograma de vacaciones</h2>
        {vacs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay vacaciones cargadas.</p>
        ) : (
          <div className="divide-y divide-border">
            {vacs.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div>
                  <p className="font-medium">🏖️ {v.person_name}{v.team ? <span className="ml-2 rounded border px-1.5 text-xs text-muted-foreground">{v.team}</span> : null}</p>
                  <p className="text-muted-foreground">{fmt(v.start_date)} – {fmt(v.end_date)} · {v.status}{v.priority ? ` · Prioridad: ${v.priority}` : ""}</p>
                  {v.note && <p className="text-xs text-muted-foreground">{v.note}</p>}
                </div>
                {editor && v.source !== "drive" && (
                  <Button variant="ghost" size="sm" aria-label="Eliminar período" onClick={async () => {
                    const { error } = await supabase.from("vacations").delete().eq("id", v.id);
                    if (error) { toast.error(error.message); return; }
                    toast.success("Eliminado");
                    qc.invalidateQueries({ queryKey: ["vacations"] });
                  }}><Trash2 className="h-4 w-4" /></Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function VacationAdmin({ onChange }: { onChange: () => void }) {
  const [f, setF] = useState({ person_name: "", start_date: "", end_date: "", status: "aprobada", priority: "", note: "" });
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const sync = useServerFn(syncVacationsFromDrive);
  const [syncing, setSyncing] = useState(false);
  const doSync = async () => {
    setSyncing(true);
    try {
      const r = await sync();
      toast.success(`Sincronizado: ${r.loaded} períodos cargados${r.pending ? ` · ${r.pending} gestores sin fecha todavía` : ""}`);
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo sincronizar");
    } finally { setSyncing(false); }
  };

  const add = async () => {
    if (!f.person_name || !f.start_date || !f.end_date) { toast.error("Completá nombre y fechas"); return; }
    if (f.end_date < f.start_date) { toast.error("La fecha final es anterior a la inicial"); return; }
    const { error } = await supabase.from("vacations").insert({ ...f, priority: f.priority || null, note: f.note || null });
    if (error) { toast.error(error.message); return; }
    if (/aprob/i.test(f.status)) {
      const fmt = (d: string) => d.split("-").reverse().join("/");
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user!.id;
      const { data: p } = await supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle();
      const { error: aErr } = await supabase.from("announcements").insert({
        title: `🏖️ Vacaciones de ${f.person_name}`,
        body: `${f.person_name} estará de licencia del ${fmt(f.start_date)} al ${fmt(f.end_date)}.\n\n¡Que disfrutes mucho tus vacaciones y descanses! ☀️✈️`,
        level: "info", author_id: uid, author_name: p?.full_name ?? null,
      });
      if (aErr) toast.error("Vacaciones cargadas, pero no se pudo publicar la novedad");
      else qc.invalidateQueries({ queryKey: ["announcements"] });
    }
    toast.success("Vacaciones cargadas");
    setF({ ...f, person_name: "", start_date: "", end_date: "", note: "", priority: "" });
    onChange();
  };

  const upload = async (file: File) => {
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const rows: Vac[] = [];
    for (const name of wb.SheetNames) {
      const data = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name]!, { defval: "" });
      for (const r of data) {
        const get = (...keys: string[]) => {
          const k = Object.keys(r).find((c) => keys.some((x) => c.toLowerCase().includes(x)));
          return k ? r[k] : "";
        };
        const person = String(get("gestor", "nombre", "apellido", "empleado") || "").trim();
        const s = toIso(get("desde", "inicio", "salida", "comienzo"));
        const e = toIso(get("hasta", "fin", "regreso", "vuelta")) ?? s;
        if (!person || !s || !e) continue;
        rows.push({ id: "", person_name: person, start_date: s, end_date: e, status: String(get("estado") || "aprobada"), note: String(get("nota", "observ", "aclara") || "") || null, priority: String(get("prioridad") || "") || null, team: null });
      }
    }
    if (!rows.length) { toast.error("No encontré filas con Gestor, Desde y Hasta"); return; }
    if (!confirm(`Se reemplazará el cronograma con ${rows.length} registros. ¿Continuar?`)) return;
    const del = await supabase.from("vacations").delete().not("id", "is", null);
    if (del.error) { toast.error(del.error.message); return; }
    const { error } = await supabase.from("vacations").insert(rows.map(({ id: _id, source: _s, ...r }) => r));
    if (error) { toast.error(error.message); return; }
    toast.success(`${rows.length} períodos cargados`);
    onChange();
  };

  return (
    <section className="rounded-xl border border-primary/30 bg-card p-4 shadow-sm sm:p-6">
      <h2 className="font-display text-xl">Gestión de vacaciones</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        «Sincronizar con Drive» lee directamente la planilla <b>VACACIONES 2027</b> y actualiza el calendario (reemplaza solo lo que vino de Drive; lo cargado a mano se mantiene). También podés subir un Excel con columnas Gestor, Desde, Hasta (reemplaza todo) o cargar un período a mano.
      </p>
      <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const x = e.target.files?.[0]; if (x) upload(x); e.target.value = ""; }} />
      <div className="mb-5 flex flex-wrap gap-2">
        <Button onClick={doSync} disabled={syncing}><RefreshCw className={cn("mr-2 h-4 w-4", syncing && "animate-spin")} />{syncing ? "Sincronizando…" : "Sincronizar con Drive (VACACIONES 2027)"}</Button>
        <Button variant="outline" onClick={() => fileRef.current?.click()}><Upload className="mr-2 h-4 w-4" />Subir Excel manualmente</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Input placeholder="Gestor" value={f.person_name} onChange={(e) => setF({ ...f, person_name: e.target.value })} />
        <label className="text-xs text-muted-foreground">Desde<Input type="date" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">Hasta<Input type="date" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></label>
        <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="aprobada">Aprobada</option><option value="solicitada">Solicitada</option>
        </select>
        <Input placeholder="Prioridad (opcional)" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} />
        <Input placeholder="Nota / aclaración" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </div>
      <Button variant="outline" className="mt-3" onClick={add}><Plus className="mr-2 h-4 w-4" />Agregar período</Button>
    </section>
  );
}
