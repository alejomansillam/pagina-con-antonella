import { useEffect, useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, ClipboardList, ExternalLink, Mail, MessageSquare, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { canEdit, myRolesQuery } from "@/lib/roles";
import { Link } from "@tanstack/react-router";
import { enviosCronograma, type Envio } from "@/lib/cronograma.functions";
import { canalCortoPortal, enviosQuery } from "@/lib/envios";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// «Hoy en la gestión»: la novedad del día, lo que se está haciendo (no es una lista de tareas).
// Va dentro de Novedades del estudio. Lo cargan y editan admin y senior; lo ve todo el equipo.
// Solo muestra el día de hoy; lo anterior queda guardado en la base (tabla plan_dia).

const TIPOS = {
  gestion: { label: "Gestión del día", icon: ClipboardList, tono: "text-sky-700 dark:text-sky-300", burbuja: "bg-sky-500/15 text-sky-700 dark:text-sky-300", borde: "border-l-sky-500" },
  chattigo: { label: "Campaña Chattigo", icon: MessageSquare, tono: "text-emerald-700 dark:text-emerald-300", burbuja: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", borde: "border-l-emerald-500" },
  mail: { label: "Mails", icon: Mail, tono: "text-violet-700 dark:text-violet-300", burbuja: "bg-violet-500/15 text-violet-700 dark:text-violet-300", borde: "border-l-violet-500" },
  importante: { label: "Importante", icon: AlertTriangle, tono: "text-amber-700 dark:text-amber-300", burbuja: "bg-amber-500/20 text-amber-700 dark:text-amber-300", borde: "border-l-amber-500" },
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
};

/** Fecha de hoy en Córdoba (AAAA-MM-DD), sin depender de la zona horaria de la PC. */
const hoyCba = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(new Date());
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");

const planQuery = (fecha: string) => ({
  queryKey: ["plan_dia", fecha] as const,
  queryFn: async (): Promise<Item[]> => {
    const { data, error } = await supabase
      .from("plan_dia")
      .select("id, fecha, tipo, cartera, hora, titulo, detalle")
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

/** Bloque «Hoy en la gestión», pensado para ir dentro de Novedades del estudio. */
export function GestionDelDia() {
  const qc = useQueryClient();
  const hoy = hoyCba();
  const { data: items = [], isError } = useQuery(planQuery(hoy));
  const { data: roles = [] } = useQuery(myRolesQuery);
  const editor = canEdit(roles);
  // Detalle del cronograma y enlace para editarlo: administradores del portal (admin y senior).
  const admin = editor;
  // Envíos del día: salen del Cronograma de envíos del portal. Si la tabla todavía no existe
  // (falta correr el SQL), se sigue leyendo la planilla de Google Sheets como antes.
  const portal = useQuery(enviosQuery(hoy, hoy));
  const leerCronograma = useServerFn(enviosCronograma);
  const planilla = useQuery({
    queryKey: ["cronograma_envios", hoy],
    queryFn: () => leerCronograma({ data: { desde: hoy, hasta: hoy } }),
    staleTime: 10 * 60_000,
    retry: false,
    enabled: portal.isError,
  });
  const envios: Envio[] = portal.isError
    ? planilla.data ?? []
    : (portal.data ?? []).map((e) => ({
        fecha: e.fecha,
        cartera: e.sin_envio ? "—" : e.cartera === "todas" ? "Todas" : e.cartera ?? "",
        padron: e.padron ?? "",
        tramo: e.tramo ?? "",
        accion: e.accion,
        canal: e.sin_envio ? "" : canalCortoPortal(e.canal),
        plantilla: e.plantilla ?? "",
        franja: e.franja ?? "",
        volumen: e.volumen != null ? e.volumen.toLocaleString("es-AR") : "",
        nota: e.nota ?? "",
      }));
  const cronoError = portal.isError && planilla.isError;
  // Quién lo leyó: reacciones por novedad y por los envíos del día.
  const canal = useId();
  const claves = [`envios:${hoy}`, ...items.map((i) => i.id)];
  const { data: lect } = useQuery({
    queryKey: ["plan_lecturas", hoy, claves.join(",")],
    queryFn: async () => {
      const [r, me] = await Promise.all([
        supabase.from("plan_lecturas").select("clave, user_id, nombre, emoji").in("clave", claves),
        supabase.auth.getUser(),
      ]);
      return { filas: (r.error ? [] : r.data ?? []) as Lectura[], uid: me.data.user?.id ?? null, ok: !r.error };
    },
    refetchInterval: 60_000,
  });
  useEffect(() => {
    const ch = supabase
      .channel(`plan-lecturas-${canal}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "plan_lecturas" }, () => qc.invalidateQueries({ queryKey: ["plan_lecturas"] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "plan_dia" }, () => qc.invalidateQueries({ queryKey: ["plan_dia"] }))
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [canal, qc]);
  const lecturas = (clave: string) =>
    lect?.ok ? <Lecturas clave={clave} filas={lect.filas.filter((f) => f.clave === clave)} uid={lect.uid} /> : null;

  // null = cerrado; "nuevo" = alta; Item = edición
  const [form, setForm] = useState<null | "nuevo" | Item>(null);

  const refrescar = () => qc.invalidateQueries({ queryKey: ["plan_dia"] });
  const borrar = async (i: Item) => {
    if (!confirm(`¿Borrar «${i.titulo}»?`)) return;
    const { error } = await supabase.from("plan_dia").delete().eq("id", i.id);
    if (error) toast.error("No se pudo borrar");
    else refrescar();
  };

  const fechaTxt = new Date(hoy + "T12:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-border bg-gradient-to-br from-primary/[0.07] via-card to-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
        <div>
          <p className="text-[11px] font-semibold text-primary">Plan del día · Hoy en la gestión</p>
          <p className="font-display text-lg leading-tight">{fechaTxt.charAt(0).toUpperCase() + fechaTxt.slice(1)}</p>
        </div>
        {editor && form === null && (
          <Button size="sm" variant="outline" onClick={() => setForm("nuevo")}>
            <Plus className="size-4" /> Agregar novedad
          </Button>
        )}
      </div>

      <div className="p-4">
        {editor && form !== null && (
          <Formulario
            key={form === "nuevo" ? "nuevo" : form.id}
            hoy={hoy}
            item={form === "nuevo" ? null : form}
            onClose={() => setForm(null)}
            onSaved={() => { setForm(null); refrescar(); }}
          />
        )}

        <Cronograma envios={envios} admin={admin} error={cronoError} pie={lecturas(`envios:${hoy}`)} />

        {isError && <p className="text-sm text-muted-foreground">No se pudo cargar la gestión del día.</p>}
        {!isError && items.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {editor
              ? "Contá qué se está haciendo hoy: foco de gestión, campañas de Chattigo, mails o algo importante. Tocá «Agregar novedad»."
              : "Todavía no hay novedades de la gestión de hoy."}
          </p>
        )}
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((i) => {
            const t = TIPOS[(i.tipo in TIPOS ? i.tipo : "gestion") as Tipo];
            const Icon = t.icon;
            const cartera = CARTERAS.find((c) => c.v === i.cartera)?.l ?? i.cartera;
            return (
              <li key={i.id} className={cn("group flex gap-3 rounded-lg border border-border border-l-4 bg-card p-3 shadow-sm", t.borde)}>
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", t.burbuja)}>
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                    <span className={cn("font-semibold", t.tono)}>{t.label}</span>
                    <span className="text-muted-foreground">· {cartera}</span>
                    {i.hora && <span className="rounded-full bg-secondary px-2 py-px font-medium text-foreground">{hhmm(i.hora)} h</span>}
                  </div>
                  <p className="mt-1 font-medium leading-snug">{i.titulo}</p>
                  {i.detalle && <p className="mt-0.5 whitespace-pre-line text-sm text-muted-foreground">{i.detalle}</p>}
                  {lecturas(i.id)}
                </div>
                {editor && (
                  <span className="flex shrink-0 flex-col gap-2 opacity-60 transition-opacity group-hover:opacity-100">
                    <button onClick={() => setForm(i)} aria-label="Editar" className="text-muted-foreground hover:text-foreground">
                      <Pencil className="size-4" />
                    </button>
                    <button onClick={() => borrar(i)} aria-label="Borrar" className="text-muted-foreground hover:text-foreground">
                      <Trash2 className="size-4" />
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Formulario({ hoy, item, onClose, onSaved }: { hoy: string; item: Item | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    fecha: item?.fecha ?? hoy,
    tipo: ((item?.tipo ?? "gestion") in TIPOS ? item?.tipo ?? "gestion" : "gestion") as Tipo,
    cartera: item?.cartera ?? "todas",
    hora: hhmm(item?.hora ?? null),
    titulo: item?.titulo ?? "",
    detalle: item?.detalle ?? "",
  });
  const [busy, setBusy] = useState(false);
  const sel = "h-9 rounded-md border border-input bg-background px-3 text-sm";
  const lbl = "flex flex-col gap-1 text-xs text-muted-foreground";

  const guardar = async () => {
    if (!f.titulo.trim()) { toast.error("Escribí la novedad"); return; }
    setBusy(true);
    const fila = {
      fecha: f.fecha || hoy,
      tipo: f.tipo,
      cartera: f.cartera,
      hora: f.hora || null,
      titulo: f.titulo.trim(),
      detalle: f.detalle.trim() || null,
    };
    const { error } = item
      ? await supabase.from("plan_dia").update(fila).eq("id", item.id)
      : await supabase.from("plan_dia").insert({ ...fila, autor: await miNombre() });
    setBusy(false);
    if (error) { toast.error("No se pudo guardar"); return; }
    toast.success(item ? "Cambios guardados" : fila.fecha === hoy ? "Agregado a hoy" : "Agregado para ese día");
    onSaved();
  };

  return (
    <div className="mb-4 space-y-3 rounded-lg bg-secondary p-3">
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
        <label className={lbl}>Día<Input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></label>
      </div>
      <label className={lbl}>Novedad *
        <Input value={f.titulo} maxLength={200} placeholder="Ej.: Hoy sale campaña de Chattigo al padrón N2" onChange={(e) => setF({ ...f, titulo: e.target.value })} />
      </label>
      <label className={lbl}>Detalle (opcional)
        <textarea rows={2} maxLength={1000} value={f.detalle} onChange={(e) => setF({ ...f, detalle: e.target.value })}
          placeholder="Plantilla, base, a quién va dirigido…"
          className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground" />
      </label>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button size="sm" onClick={guardar} disabled={busy}>{item ? "Guardar cambios" : "Agregar"}</Button>
      </div>
    </div>
  );
}

const canalTipo = (canal: string): Tipo => (/mail|outlook/i.test(canal) ? "mail" : /meta|whats/i.test(canal) ? "chattigo" : "gestion");
const canalCorto = (canal: string) => (/meta|whats/i.test(canal) ? "WhatsApp" : /outlook/i.test(canal) ? "Outlook" : /mail/i.test(canal) ? "Mail" : canal.trim() || "—");

/**
 * Envíos del día según el Cronograma de envíos del portal (o la planilla, si la tabla aún no existe).
 * Admin: detalle completo y acceso a editar la planilla. Equipo: versión simple (cartera, qué sale y por dónde).
 */
function Cronograma({ envios, admin, error, pie }: { envios: Envio[]; admin: boolean; error: boolean; pie: React.ReactNode }) {
  const reales = envios.filter((e) => e.cartera && e.cartera !== "—");
  const sinEnvio = envios.length > 0 && reales.length === 0;
  if (!admin && (error || envios.length === 0)) return null;

  return (
    <div className="mb-4 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <CalendarClock className="size-4 text-primary" aria-hidden /> Envíos programados hoy
        </p>
        {admin && (
          <Link to="/envios" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            Ver o agregar envíos <ExternalLink className="size-3" aria-hidden />
          </Link>
        )}
      </div>

      {error && admin && (
        <p className="mt-2 text-sm text-muted-foreground">
          No se pudo leer el cronograma de envíos.
        </p>
      )}
      {!error && envios.length === 0 && admin && <p className="mt-2 text-sm text-muted-foreground">No hay envíos cargados para hoy.</p>}
      {sinEnvio && <p className="mt-2 text-sm text-muted-foreground">Hoy no hay envío por Meta: día para atender el remanente.</p>}

      {reales.length > 0 && (
        <ul className="mt-2 divide-y divide-border/70">
          {reales.map((e, i) => {
            const t = TIPOS[canalTipo(e.canal)];
            const Icon = /meta|whats/i.test(e.canal) ? Send : t.icon;
            return (
              <li key={i} className="flex items-start gap-3 py-2">
                <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full", t.burbuja)}>
                  <Icon className="size-3.5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <p>
                    <span className="font-semibold">{e.cartera}{e.tramo && ` ${e.tramo}`}</span> · {e.accion}
                    <span className="text-muted-foreground"> · {canalCorto(e.canal)}</span>
                    {admin && e.volumen && <span className="text-muted-foreground"> · {e.volumen}</span>}
                  </p>
                  {admin && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {[e.plantilla && `Plantilla: ${e.plantilla}`, e.franja && `Franja: ${e.franja}`, e.padron && `Padrón ${e.padron}`, e.nota]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(reales.length > 0 || sinEnvio) && pie}
    </div>
  );
}

type Lectura = { clave: string; user_id: string; nombre: string | null; emoji: string };
const LEIDO = [
  { e: "👀", t: "Visto" },
  { e: "👍", t: "Entendido" },
  { e: "✅", t: "Hecho" },
];

/** Reacciones para saber quién leyó cada novedad. Muestra los nombres de quienes reaccionaron. */
function Lecturas({ clave, filas, uid }: { clave: string; filas: Lectura[]; uid: string | null }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const toggle = async (emoji: string) => {
    if (!uid || busy) return;
    setBusy(true);
    const mia = filas.some((f) => f.user_id === uid && f.emoji === emoji);
    const { error } = mia
      ? await supabase.from("plan_lecturas").delete().eq("clave", clave).eq("user_id", uid).eq("emoji", emoji)
      : await supabase.from("plan_lecturas").insert({ clave, user_id: uid, emoji, nombre: await miNombre() });
    setBusy(false);
    if (error) toast.error("No se pudo guardar");
    qc.invalidateQueries({ queryKey: ["plan_lecturas"] });
  };
  const quienes = [...new Set(filas.map((f) => (f.nombre || "Alguien").split(" ")[0]))];
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {LEIDO.map(({ e, t }) => {
        const n = filas.filter((f) => f.emoji === e).length;
        const mia = filas.some((f) => f.emoji === e && f.user_id === uid);
        const nombres = filas.filter((f) => f.emoji === e).map((f) => f.nombre || "Alguien").join(", ");
        return (
          <button
            key={e}
            type="button"
            onClick={() => void toggle(e)}
            title={nombres ? `${t}: ${nombres}` : t}
            aria-pressed={mia}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors",
              mia ? "border-primary bg-primary/10 font-semibold" : "border-border hover:bg-secondary",
            )}
          >
            {e} <span>{t}</span>{n > 0 && <span className="text-muted-foreground">{n}</span>}
          </button>
        );
      })}
      {quienes.length > 0 && (
        <span className="text-[11px] text-muted-foreground">
          Lo vieron: {quienes.slice(0, 5).join(", ")}{quienes.length > 5 ? ` y ${quienes.length - 5} más` : ""}
        </span>
      )}
    </div>
  );
}
