import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarClock, CheckCircle2, Medal, Target, Users } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  diasHabilesHasta,
  indicadores,
  num,
  pct,
  pesos,
  tableroQuery,
  type Config,
  type Estado,
  type Fila,
  type Indicador,
} from "@/lib/tablero";

const TONO: Record<Estado, { ring: string; text: string; chip: string; bar: string; label: string }> = {
  ok: { ring: "stroke-emerald-500", text: "text-emerald-600", chip: "bg-emerald-500/10 text-emerald-700", bar: "bg-emerald-500", label: "Meta cumplida" },
  cerca: { ring: "stroke-amber-500", text: "text-amber-600", chip: "bg-amber-500/10 text-amber-700", bar: "bg-amber-500", label: "Muy cerca" },
  bajo: { ring: "stroke-rose-500", text: "text-rose-600", chip: "bg-rose-500/10 text-rose-700", bar: "bg-rose-500", label: "En camino" },
  sin: { ring: "stroke-muted-foreground/30", text: "text-muted-foreground", chip: "bg-secondary text-muted-foreground", bar: "bg-muted-foreground/30", label: "Sin datos" },
};

/** Sube de 0 al valor final al montar (respeta reduced-motion). */
function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

function Anillo({ avance, estado, size = 112 }: { avance: number | null; estado: Estado; size?: number }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const shown = useCountUp(Math.min(1, avance ?? 0));
  const label = useCountUp((avance ?? 0) * 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" className="stroke-secondary" />
        <circle
          cx="50" cy="50" r={r} fill="none" strokeWidth="9" strokeLinecap="round"
          className={TONO[estado].ring}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown)}
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="font-display text-2xl font-bold leading-none tabular-nums">
          {avance == null ? "—" : `${Math.round(label)}%`}
        </span>
        <span className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">de la meta</span>
      </div>
    </div>
  );
}

function Tarjeta({ i, dias, equipos }: { i: Indicador; dias: number | null; equipos: number }) {
  const falta = useCountUp(i.falta ?? 0);
  const cumplido = i.falta === 0;
  const porDia = dias && i.falta ? i.falta / dias : null;
  const porEquipo = porDia && equipos ? porDia / equipos : null;
  const t = TONO[i.estado];
  return (
    <article className="surface surface-lift flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold leading-tight">{i.nombre}</h3>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", t.chip)}>{t.label}</span>
      </div>
      <div className="flex items-center gap-4">
        <Anillo avance={i.avance} estado={i.estado} />
        <div className="min-w-0">
          {i.falta == null ? (
            <p className="text-sm text-muted-foreground">Sin datos cargados</p>
          ) : cumplido ? (
            <p className="flex items-center gap-1.5 font-display text-2xl font-bold text-emerald-600">
              <CheckCircle2 className="size-6" aria-hidden /> ¡Logrado!
            </p>
          ) : (
            <>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Faltan</p>
              <p className="font-display text-3xl font-bold leading-tight tabular-nums">
                {i.unidad === "$" ? pesos(falta) : num(Math.round(falta))}
              </p>
              {i.unidad === "cuentas" && <p className="text-xs text-muted-foreground">cuentas</p>}
            </>
          )}
        </div>
      </div>
      {porDia != null && !cumplido && (
        <p className="rounded-lg bg-secondary/70 px-3 py-2 text-sm">
          Entre todos: <strong className="tabular-nums">{i.unidad === "$" ? pesos(porDia) : num(Math.ceil(porDia))}</strong> por día
          {porEquipo != null && (
            <>
              {" · "}
              <strong className="tabular-nums">{i.unidad === "$" ? pesos(porEquipo) : num(Math.ceil(porEquipo))}</strong> por equipo
            </>
          )}
        </p>
      )}
      <p className="mt-auto text-xs text-muted-foreground">
        Hoy <span className={cn("font-semibold tabular-nums", t.text)}>{pct(i.vamos, 2)}</span> · Meta{" "}
        <span className="font-semibold tabular-nums text-foreground">{pct(i.objetivo)}</span>
      </p>
    </article>
  );
}

function Equipos({ equipos, config, dias }: { equipos: Fila[]; config: Config; dias: number | null }) {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setListo(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <section className="space-y-4">
      <div>
        <h3 className="flex items-center gap-2 font-display text-2xl">
          <Users className="size-5 text-gold" aria-hidden /> Cada equipo hacia la meta
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Lo que le falta a cada equipo{dias ? " y cuánto suma por día para llegar al cierre" : ""}. Si cada equipo llega a su parte, llegamos todos.
        </p>
      </div>
      <div className="stagger-children grid gap-4 md:grid-cols-3">
        {equipos.map((e) => {
          const objs = indicadores(e, config).filter((i) => i.unidad === "cuentas");
          const listos = objs.filter((i) => i.falta === 0).length;
          return (
            <article key={e.nombre} className="surface surface-lift p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-display text-2xl font-bold">{e.nombre}</h4>
                <span className="text-xs text-muted-foreground">{num(e.padron)} cuentas</span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {listos} de {objs.length} metas logradas · avance del padrón {pct(e.gestionadas / (e.padron || 1), 0)}
              </p>
              <ul className="mt-4 space-y-4">
                {objs.map((i) => {
                  const w = Math.min(100, (i.avance ?? 0) * 100);
                  const porDia = dias && i.falta ? Math.ceil(i.falta / dias) : null;
                  return (
                    <li key={i.clave}>
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium">{i.nombre.replace("Cuentas con pagos", "Con pagos").replace("Cuentas con ", "")}</span>
                        <span className={cn("tabular-nums text-xs", TONO[i.estado].text)}>{pct(i.vamos)} / {pct(i.objetivo)}</span>
                      </div>
                      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-secondary">
                        <div
                          className={cn("h-full rounded-full transition-[width] duration-1000 ease-out motion-reduce:transition-none", TONO[i.estado].bar)}
                          style={{ width: listo ? `${w}%` : "0%" }}
                        />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {i.falta === 0 ? (
                          <span className="font-medium text-emerald-600">✓ Meta lograda</span>
                        ) : i.falta != null ? (
                          <>
                            Faltan <strong className="text-foreground tabular-nums">{num(i.falta)}</strong>
                            {porDia != null && <> · <strong className="text-foreground tabular-nums">{num(porDia)}</strong> por día</>}
                          </>
                        ) : (
                          "—"
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </div>
    </section>
  );
}

const fecha = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function ComoVamos({ compact = false }: { compact?: boolean }) {
  const { data, isLoading } = useQuery(tableroQuery);
  const c = data?.config ?? null;
  const items = indicadores(data?.total ?? null, c);
  const dias = diasHabilesHasta(c?.fin_periodo);
  const nEquipos = data?.equipos.length ?? 0;
  const logrados = items.filter((i) => i.falta === 0).length;

  return (
    <div className="space-y-5">
      <section className="ink-panel relative overflow-hidden p-6 md:p-8">
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="eyebrow">Objetivos del equipo · {c?.periodo ?? "N1"}</p>
            <h2 className="mt-2 flex items-center gap-2 font-display text-3xl md:text-4xl">
              <Target className="size-7 text-gold" aria-hidden /> Cómo vamos
            </h2>
            <p className="mt-2 text-sm text-ink-foreground/70">
              {data?.carga?.uploaded_at
                ? `Actualizado ${fecha(data.carga.uploaded_at)} · ${num(data.total?.padron ?? 0)} cuentas · ${nEquipos} equipos`
                : isLoading
                  ? "Cargando…"
                  : "Todavía no se cargó el tablero del día"}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {dias != null && (
              <div className="rounded-xl border border-ink-foreground/15 bg-ink-foreground/[0.06] px-4 py-3">
                <p className="flex items-center gap-1.5 text-xs text-ink-foreground/70">
                  <CalendarClock className="size-3.5" aria-hidden /> Para el cierre
                </p>
                <p className="font-display text-3xl font-bold leading-tight text-gold-soft tabular-nums">
                  {dias} <span className="text-base font-medium">días hábiles</span>
                </p>
              </div>
            )}
            {items.length > 0 && (
              <div className="rounded-xl border border-ink-foreground/15 bg-ink-foreground/[0.06] px-4 py-3">
                <p className="text-xs text-ink-foreground/70">Metas logradas</p>
                <p className="font-display text-3xl font-bold leading-tight tabular-nums">
                  {logrados}<span className="text-base font-medium text-ink-foreground/60"> de {items.length}</span>
                </p>
              </div>
            )}
            {c && (
              <div className="rounded-xl border border-ink-foreground/15 bg-ink-foreground/[0.06] px-4 py-3">
                <p className="flex items-center gap-1.5 text-xs text-ink-foreground/70">
                  <Medal className="size-3.5" aria-hidden /> Ranking · meta {c.obj_ranking}
                </p>
                <p className="font-display text-3xl font-bold leading-tight">{c.ranking || "—"}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="stagger-children grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((i) => (
          <Tarjeta key={i.clave} i={i} dias={dias} equipos={nEquipos} />
        ))}
      </div>

      {c && data?.equipos.length ? <Equipos equipos={data.equipos} config={c} dias={dias} /> : null}

      {compact && (
        <Link to="/tablero" className="link-gold inline-flex items-center gap-1.5 text-sm font-medium">
          Ver el tablero completo <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}
