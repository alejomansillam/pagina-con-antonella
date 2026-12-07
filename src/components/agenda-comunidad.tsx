import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, CalendarDays, MessageCircle } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { nombrePila } from "@/components/vacaciones-aviso";
import { HOLIDAYS, isoDate } from "@/lib/feriados";
import { collectBirthdays, fichaQuery, staffDirectoryQuery, waLink } from "@/lib/staff";
import { vacacionesEnVivo } from "@/lib/vacations.functions";
import { cn } from "@/lib/utils";

/** Tipos de evento con su identidad visual. */
const TIPOS = {
  cumple: { emoji: "🎂", label: "Cumpleaños", tile: "bg-rose-500 text-white", tag: "bg-rose-500/10 text-rose-700", ring: "ring-rose-300/60" },
  vacaciones: { emoji: "🌴", label: "Vacaciones", tile: "bg-sky-500 text-white", tag: "bg-sky-500/10 text-sky-700", ring: "ring-sky-300/60" },
  regreso: { emoji: "👋", label: "Regreso", tile: "bg-emerald-500 text-white", tag: "bg-emerald-500/10 text-emerald-700", ring: "ring-emerald-300/60" },
  feriado: { emoji: "🇦🇷", label: "Feriado", tile: "bg-amber-500 text-white", tag: "bg-amber-500/10 text-amber-700", ring: "ring-amber-300/60" },
  reunion: { emoji: "👥", label: "Reunión", tile: "bg-primary text-primary-foreground", tag: "bg-primary/10 text-primary", ring: "ring-primary/30" },
  capacitacion: { emoji: "🎓", label: "Capacitación", tile: "bg-violet-500 text-white", tag: "bg-violet-500/10 text-violet-700", ring: "ring-violet-300/60" },
  cierre: { emoji: "📊", label: "Cierre", tile: "bg-slate-600 text-white", tag: "bg-slate-500/10 text-slate-700", ring: "ring-slate-300/60" },
  social: { emoji: "🥂", label: "Evento social", tile: "bg-gold text-ink", tag: "bg-gold/15 text-amber-800", ring: "ring-gold/50" },
  otro: { emoji: "📌", label: "Fecha especial", tile: "bg-muted-foreground text-white", tag: "bg-secondary text-muted-foreground", ring: "ring-border" },
} as const;
type Tipo = keyof typeof TIPOS;

type Evento = {
  id: string;
  fecha: string; // ISO yyyy-mm-dd
  tipo: Tipo;
  titulo: string;
  detalle?: string | null;
  whatsapp?: string | null;
};

const DIAS_PROXIMOS = 45;

const calendarioQuery = (desde: string, hasta: string) => ({
  queryKey: ["agenda_comunidad", desde, hasta] as const,
  queryFn: async () => {
    const { data, error } = await supabase
      .from("calendar_events")
      .select("id, event_date, end_date, start_time, title, kind, note")
      .lte("event_date", hasta)
      .or(`event_date.gte.${desde},end_date.gte.${desde}`)
      .order("event_date");
    if (error) return [];
    return data ?? [];
  },
  staleTime: 5 * 60_000,
});

const masDias = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00");
  d.setDate(d.getDate() + n);
  return isoDate(d);
};
const diasEntre = (a: string, b: string) =>
  Math.round((new Date(b + "T12:00").getTime() - new Date(a + "T12:00").getTime()) / 86_400_000);

function relativo(n: number) {
  if (n === 0) return "Hoy";
  if (n === 1) return "Mañana";
  return `En ${n} días`;
}

/** Une cumpleaños, vacaciones, calendario y feriados en una sola agenda, sin carga extra. */
function useEventos(hoy: string) {
  const hasta = masDias(hoy, DIAS_PROXIMOS);
  const { data: staff = [] } = useQuery(staffDirectoryQuery);
  const { data: ficha = null } = useQuery(fichaQuery);
  const { data: cal = [] } = useQuery(calendarioQuery(hoy, hasta));
  const leerVacaciones = useServerFn(vacacionesEnVivo);
  const { data: vac = [] } = useQuery({
    queryKey: ["vacaciones_en_vivo"],
    queryFn: () => leerVacaciones(),
    staleTime: 10 * 60_000,
    retry: false,
  });

  return useMemo(() => {
    const ev: Evento[] = [];
    const dentro = (f: string) => f >= hoy && f <= hasta;
    const y = Number(hoy.slice(0, 4));

    for (const b of collectBirthdays(staff, ficha)) {
      for (const yy of [y, y + 1]) {
        const f = `${yy}-${String(b.month).padStart(2, "0")}-${String(b.day).padStart(2, "0")}`;
        if (dentro(f)) ev.push({ id: `b-${b.id}-${yy}`, fecha: f, tipo: "cumple", titulo: b.name, detalle: b.role, whatsapp: b.whatsapp ?? null });
      }
    }
    for (const v of vac) {
      const nombre = nombrePila(v.person_name);
      if (dentro(v.start_date))
        ev.push({ id: `vs-${v.person_name}-${v.start_date}`, fecha: v.start_date, tipo: "vacaciones", titulo: `${nombre} sale de vacaciones`, detalle: `Vuelve el ${corta(v.end_date)}` });
      if (dentro(v.end_date))
        ev.push({ id: `vr-${v.person_name}-${v.end_date}`, fecha: v.end_date, tipo: "regreso", titulo: `Vuelve ${nombre}`, detalle: "¡Bienvenida/o de vuelta!" });
    }
    const feriadosCal = new Set<string>();
    for (const e of cal) {
      const tipo = (e.kind in TIPOS ? e.kind : "otro") as Tipo;
      if (e.kind === "cumpleanos") continue; // los cumpleaños salen de las fichas
      const f = e.event_date < hoy && e.end_date && e.end_date >= hoy ? hoy : e.event_date;
      if (!dentro(f)) continue;
      if (tipo === "feriado") feriadosCal.add(f);
      const hora = e.start_time ? e.start_time.slice(0, 5) + " h" : null;
      ev.push({ id: `c-${e.id}`, fecha: f, tipo, titulo: e.title, detalle: [hora, e.note].filter(Boolean).join(" · ") || null });
    }
    for (const [f, nombre] of Object.entries(HOLIDAYS)) {
      if (dentro(f) && !feriadosCal.has(f)) ev.push({ id: `h-${f}`, fecha: f, tipo: "feriado", titulo: nombre, detalle: "Feriado nacional" });
    }
    return ev.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.tipo.localeCompare(b.tipo));
  }, [staff, ficha, cal, vac, hoy, hasta]);
}

const corta = (iso: string) => new Date(iso + "T12:00").toLocaleDateString("es-AR", { day: "numeric", month: "numeric" });

function Tarjeta({ e, hoy, destacada }: { e: Evento; hoy: string; destacada?: boolean }) {
  const t = TIPOS[e.tipo];
  const d = new Date(e.fecha + "T12:00");
  const n = diasEntre(hoy, e.fecha);
  return (
    <article
      className={cn(
        "surface surface-lift flex items-center gap-4 p-4",
        destacada && cn("ring-2", t.ring, "bg-gradient-to-br from-card to-secondary/40"),
      )}
    >
      <div className={cn("grid w-14 shrink-0 place-items-center rounded-xl py-2 text-center shadow-sm", t.tile)}>
        <span className="text-[10px] font-semibold uppercase leading-none tracking-wide opacity-90">
          {d.toLocaleDateString("es-AR", { weekday: "short" }).replace(".", "")}
        </span>
        <span className="font-display text-2xl font-bold leading-tight">{d.getDate()}</span>
        <span className="text-[10px] font-semibold uppercase leading-none opacity-90">
          {d.toLocaleDateString("es-AR", { month: "short" }).replace(".", "")}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", n === 0 ? "bg-gold text-ink" : "bg-secondary text-foreground")}>
            {relativo(n)}
          </span>
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", t.tag)}>
            {t.emoji} {t.label}
          </span>
        </div>
        <p className={cn("mt-1.5 line-clamp-2 font-semibold leading-snug", destacada && "text-lg")}>
          {e.tipo === "cumple" ? (n === 0 ? `¡Hoy cumple ${e.titulo}!` : `Cumple ${e.titulo}`) : e.titulo}
        </p>
        {e.detalle && <p className="truncate text-xs text-muted-foreground">{e.detalle}</p>}
      </div>
      {e.tipo === "cumple" && n === 0 && e.whatsapp && (
        <a
          href={waLink(e.whatsapp)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition-transform hover:-translate-y-0.5"
        >
          <MessageCircle className="size-3.5" aria-hidden /> Saludar
        </a>
      )}
    </article>
  );
}

function Bloque({ titulo, sub, children }: { titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-3 flex items-baseline gap-2">
        <h3 className="font-display text-xl">{titulo}</h3>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </div>
      {children}
    </div>
  );
}

/**
 * Agenda de la comunidad: Hoy / Esta semana / Próximos, con tarjetas por tipo de evento.
 * Datos: fichas (cumpleaños), planilla de vacaciones, Calendario del portal y feriados nacionales.
 */
export function AgendaComunidad() {
  const hoy = isoDate(new Date());
  const eventos = useEventos(hoy);
  const enSemana = masDias(hoy, 7);
  const deHoy = eventos.filter((e) => e.fecha === hoy);
  const semana = eventos.filter((e) => e.fecha > hoy && e.fecha <= enSemana);
  const proximos = eventos.filter((e) => e.fecha > enSemana).slice(0, 9);

  return (
    <section className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-2xl">
            <CalendarDays className="size-5 text-primary" aria-hidden /> Agenda del equipo
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Cumpleaños, vacaciones, reuniones y fechas especiales.</p>
        </div>
        <Link to="/calendario" className="link-gold inline-flex items-center gap-1.5 text-sm font-medium">
          Ver calendario completo <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>

      <Bloque titulo="Hoy" sub={new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })}>
        {deHoy.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {deHoy.map((e) => (
              <Tarjeta key={e.id} e={e} hoy={hoy} destacada />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
            Hoy no hay eventos. Mirá lo que viene 👇
          </p>
        )}
      </Bloque>

      {semana.length > 0 && (
        <Bloque titulo="Esta semana" sub="Próximos 7 días">
          <div className="stagger-children grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {semana.map((e) => (
              <Tarjeta key={e.id} e={e} hoy={hoy} />
            ))}
          </div>
        </Bloque>
      )}

      {proximos.length > 0 && (
        <Bloque titulo="Próximos eventos" sub={`Hasta ${DIAS_PROXIMOS} días`}>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {proximos.map((e) => (
              <Tarjeta key={e.id} e={e} hoy={hoy} />
            ))}
          </div>
        </Bloque>
      )}
    </section>
  );
}
