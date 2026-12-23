import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Flame,
  Gauge,
  Medal,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";

import { cn } from "@/lib/utils";
import {
  avanceDesdeAnterior,
  diasHabilesAlCierre,
  finDeMes,
  historialQuery,
  ritmoMes,
  indicadores,
  num,
  nombreCartera,
  padronInfo,
  pct,
  pesos,
  tableroQuery,
  type CarteraTablero,
  type Config,
  type Avance,
  type Estado,
  type EstadoRitmo,
  type Fila,
  type Indicador,
  tieneObjetivos,
  ZONA_PREMIO,
  conPremio,
} from "@/lib/tablero";

/** $ abreviado para que entre en la tarjeta: $ 207,9 M */
const pesosCorto = (v: number) =>
  v >= 1_000_000
    ? `$ ${(v / 1_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M`
    : pesos(v);

const TONO: Record<
  Estado,
  { ring: string; text: string; chip: string; bar: string; label: string }
> = {
  ok: {
    ring: "stroke-emerald-500",
    text: "text-emerald-600",
    chip: "bg-emerald-500/10 text-emerald-700",
    bar: "bg-gradient-to-r from-emerald-400 to-emerald-600",
    label: "Meta cumplida",
  },
  cerca: {
    ring: "stroke-amber-500",
    text: "text-amber-600",
    chip: "bg-amber-500/10 text-amber-700",
    bar: "bg-gradient-to-r from-amber-400 to-amber-500",
    label: "Zona premio",
  },
  bajo: {
    ring: "stroke-sky-500",
    text: "text-sky-700",
    chip: "bg-sky-500/10 text-sky-700",
    bar: "bg-gradient-to-r from-sky-400 to-sky-600",
    label: "En camino",
  },
  sin: {
    ring: "stroke-muted-foreground/30",
    text: "text-muted-foreground",
    chip: "bg-secondary text-muted-foreground",
    bar: "bg-muted-foreground/30",
    label: "Sin datos",
  },
};

const RITMO: Record<EstadoRitmo, { chip: string; label: string }> = {
  al_dia: { chip: "bg-emerald-500/10 text-emerald-700", label: "Al día con el ritmo" },
  cerca: { chip: "bg-amber-500/10 text-amber-700", label: "Cerca del ritmo" },
  debajo: { chip: "bg-sky-500/10 text-sky-700", label: "Debajo del ritmo" },
  sin: { chip: "bg-secondary text-muted-foreground", label: "Sin datos" },
};

const fechaCorta = (iso: string) =>
  new Date(iso + "T12:00").toLocaleDateString("es-AR", { day: "numeric", month: "numeric" });

/** «+45 positivos · +12 planes · +3 con pago», solo lo que subió. */
function textoAvance(a: Avance) {
  return [
    a.positivos && `+${num(a.positivos)} positivos`,
    a.planes && `+${num(a.planes)} ${a.planes === 1 ? "plan" : "planes"}`,
    a.pagos && `+${num(a.pagos)} con pago`,
    !a.positivos && !a.planes && !a.pagos && a.gestionadas && `+${num(a.gestionadas)} gestionadas`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Sube de 0 al valor final al montar (respeta reduced-motion). */
function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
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

function Anillo({
  avance,
  estado,
  size = 112,
  premio = true,
}: {
  avance: number | null;
  estado: Estado;
  size?: number;
  premio?: boolean;
}) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const shown = useCountUp(Math.min(1, avance ?? 0));
  const label = useCountUp((avance ?? 0) * 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" className="stroke-secondary" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          className={TONO[estado].ring}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown)}
        />
        {/* Marca de zona premio (90% de la meta) */}
        {premio && (
          <circle
            cx={50 + r * Math.cos(2 * Math.PI * ZONA_PREMIO)}
            cy={50 + r * Math.sin(2 * Math.PI * ZONA_PREMIO)}
            r="3.2"
            className="fill-gold stroke-card"
            strokeWidth="1.5"
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="font-display text-2xl font-bold leading-none tabular-nums">
          {avance == null ? "—" : `${Math.round(label)}%`}
        </span>
        <span className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
          de la meta
        </span>
      </div>
    </div>
  );
}

/** compacto: con 5 indicadores (111) el anillo y lo que falta van uno debajo del otro, para que entren prolijos. */
function Tarjeta({
  i,
  dias,
  equipos,
  compacto = false,
  premio = true,
}: {
  i: Indicador;
  dias: number | null;
  equipos: number;
  compacto?: boolean;
  premio?: boolean;
}) {
  const falta = useCountUp(i.falta ?? 0);
  const cumplido = i.falta === 0;
  const porDia = dias && i.falta ? i.falta / dias : null;
  const porEquipo = porDia && equipos ? porDia / equipos : null;
  const t = TONO[i.estado];
  if (i.objetivo == null) {
    return (
      <article className="surface surface-lift flex flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold leading-tight">{i.nombre}</h3>
          <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            Sin objetivo
          </span>
        </div>
        <p className="font-display text-4xl font-bold tabular-nums">{pct(i.vamos, 2)}</p>
        <p className="mt-auto text-xs text-muted-foreground">
          {i.vamos == null
            ? "Sin datos cargados"
            : i.unidad === "$"
              ? "Cobranza sobre el padrón"
              : "Sobre el total del padrón"}{" "}
          · objetivo a definir
        </p>
      </article>
    );
  }
  return (
    <article
      className={cn(
        "surface surface-lift flex flex-col gap-4 p-5",
        i.estado === "ok" && "ring-2 ring-emerald-400/40",
      )}
    >
      <div
        className={cn(
          "flex gap-2",
          compacto ? "min-h-[4.25rem] flex-col items-start gap-1.5" : "items-start justify-between",
        )}
      >
        <h3 className="font-semibold leading-tight">{i.nombre}</h3>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
            cumplido ? t.chip : RITMO[i.ritmo].chip,
          )}
        >
          {cumplido ? t.label : RITMO[i.ritmo].label}
        </span>
      </div>
      <div
        className={cn(
          "flex",
          compacto ? "flex-col items-center gap-2 text-center" : "items-center gap-4",
        )}
      >
        <Anillo avance={i.avance} estado={i.estado} premio={premio} />
        <div className={cn("min-w-0", compacto && "flex flex-col items-center")}>
          {i.falta == null ? (
            <p className="text-sm text-muted-foreground">Sin datos cargados</p>
          ) : cumplido ? (
            <p
              className={cn(
                "flex items-center gap-1.5 font-display font-bold text-emerald-600",
                compacto ? "text-xl" : "text-2xl",
              )}
            >
              <CheckCircle2 className="size-6" aria-hidden /> ¡Logrado!
            </p>
          ) : (
            <>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Faltan</p>
              <p
                className={cn(
                  "whitespace-nowrap font-display font-bold leading-tight tabular-nums",
                  i.unidad === "$" ? "text-2xl" : "text-3xl",
                )}
              >
                {i.unidad === "$" ? pesosCorto(falta) : num(Math.round(falta))}
              </p>
              {i.unidad === "cuentas" && <p className="text-xs text-muted-foreground">cuentas</p>}
            </>
          )}
        </div>
      </div>
      {!cumplido && i.faltaRitmo != null && (
        <p className="flex items-center gap-1.5 text-sm">
          <Gauge
            className={cn(
              "size-4 shrink-0",
              i.ritmo === "al_dia" ? "text-emerald-600" : "text-sky-600",
            )}
            aria-hidden
          />
          {i.faltaRitmo > 0 ? (
            <span>
              A{" "}
              <strong className="tabular-nums">
                {i.unidad === "$" ? pesosCorto(i.faltaRitmo) : num(i.faltaRitmo)}
              </strong>{" "}
              de ir al ritmo de hoy
            </span>
          ) : (
            <span className="font-medium text-emerald-700">¡Vamos al ritmo del mes! 🙌</span>
          )}
        </p>
      )}
      {!cumplido && i.faltaPremio != null && (
        <p className="flex items-center gap-1.5 text-sm">
          {i.faltaPremio > 0 ? (
            <>
              <Target className="size-4 shrink-0 text-gold" aria-hidden />
              <span>
                A{" "}
                <strong className="tabular-nums">
                  {i.unidad === "$" ? pesosCorto(i.faltaPremio) : num(i.faltaPremio)}
                </strong>{" "}
                de la zona premio
              </span>
            </>
          ) : (
            <>
              <Flame className="size-4 shrink-0 text-amber-500" aria-hidden />
              <span className="font-medium text-amber-700">¡En zona premio! A cerrar el 100%</span>
            </>
          )}
        </p>
      )}
      {porDia != null && !cumplido && (
        <p className="rounded-lg bg-secondary/70 px-3 py-2 text-sm">
          Entre todos:{" "}
          <strong className="tabular-nums">
            {i.unidad === "$" ? pesosCorto(porDia) : num(Math.ceil(porDia))}
          </strong>{" "}
          por día
          {porEquipo != null && equipos > 1 && (
            <>
              {" · "}
              <strong className="tabular-nums">
                {i.unidad === "$" ? pesosCorto(porEquipo) : num(Math.ceil(porEquipo))}
              </strong>{" "}
              por equipo
            </>
          )}
        </p>
      )}
      <p className="mt-auto text-xs text-muted-foreground">
        Hoy <span className={cn("font-semibold tabular-nums", t.text)}>{pct(i.vamos, 2)}</span> ·
        Meta{" "}
        <span className="font-semibold tabular-nums text-foreground">
          {pct(i.objetivo, decs(i.objetivo))}
        </span>
      </p>
    </article>
  );
}

function Equipos({
  equipos,
  config,
  dias,
}: {
  equipos: Fila[];
  config: Config;
  dias: number | null;
}) {
  const { data: fotos = [] } = useQuery(historialQuery);
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setListo(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <section className="space-y-4">
      <div>
        <h3 className="flex items-center gap-2 font-display text-2xl">
          <Users className="size-5 text-gold" aria-hidden />{" "}
          {equipos.length > 1 ? "Cada equipo hacia la meta" : "El equipo hacia la meta"}
        </h3>
        {equipos.length > 1 && (
          <p className="mt-1 text-sm text-muted-foreground">
            Lo que le falta a cada equipo
            {dias ? " y cuánto suma por día para llegar al cierre" : ""}. Si cada equipo llega a su
            parte, llegamos todos.
          </p>
        )}
      </div>
      <div className="stagger-children grid gap-4 md:grid-cols-3">
        {equipos.map((e) => {
          const objs = indicadores(e, config, undefined, equipos.length === 1).filter(
            (i) => i.unidad === "cuentas",
          );
          const listos = objs.filter((i) => i.falta === 0).length;
          const conMeta = objs.some((i) => i.objetivo != null);
          const conRitmo = objs.filter((i) => i.ritmo !== "sin");
          const alRitmo = conRitmo.length > 0 && conRitmo.every((i) => i.ritmo === "al_dia");
          const avance = avanceDesdeAnterior(fotos, config.codigo, e.equipo ?? "");
          return (
            <article
              key={e.nombre}
              className={cn(
                "surface surface-lift relative p-5",
                alRitmo && "ring-2 ring-emerald-400/50",
              )}
            >
              {alRitmo && (
                <span className="absolute -top-3 left-5 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow">
                  <Gauge className="size-3" aria-hidden /> Al ritmo del mes
                </span>
              )}
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-display text-2xl font-bold">{e.nombre}</h4>
                <span className="text-xs text-muted-foreground">{num(e.padron)} cuentas</span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {conMeta && `${listos} de ${objs.length} metas logradas · `}avance del padrón{" "}
                {pct(e.gestionadas / (e.padron || 1), 0)}
              </p>
              {avance && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700">
                  <TrendingUp className="size-3.5" aria-hidden /> {textoAvance(avance)} desde el{" "}
                  {fechaCorta(avance.desde)}
                </p>
              )}
              <ul className="mt-4 space-y-4">
                {objs.map((i) => {
                  const w = Math.min(100, (i.avance ?? 0) * 100);
                  const porDia = dias && i.falta ? Math.ceil(i.falta / dias) : null;
                  return (
                    <li key={i.clave}>
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium">
                          {i.nombre
                            .replace("Cuentas con pagos", "Con pagos")
                            .replace("Cuentas con ", "")}
                        </span>
                        <span className={cn("tabular-nums text-xs", TONO[i.estado].text)}>
                          {pct(i.vamos, decs(i.objetivo))}
                          {i.objetivo != null && ` / ${pct(i.objetivo, decs(i.objetivo))}`}
                        </span>
                      </div>
                      {i.objetivo != null && (
                        <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-secondary">
                          <div
                            className={cn(
                              "h-full rounded-full transition-[width] duration-1000 ease-out motion-reduce:transition-none",
                              TONO[i.estado].bar,
                            )}
                            style={{ width: listo ? `${w}%` : "0%" }}
                          />
                        </div>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {i.falta === 0 ? (
                          <span className="font-medium text-emerald-600">✓ Meta lograda</span>
                        ) : i.falta != null ? (
                          <>
                            Faltan{" "}
                            <strong className="text-foreground tabular-nums">{num(i.falta)}</strong>
                            {porDia != null && (
                              <>
                                {" "}
                                ·{" "}
                                <strong className="text-foreground tabular-nums">
                                  {num(porDia)}
                                </strong>{" "}
                                por día
                              </>
                            )}
                            {i.faltaRitmo != null &&
                              (i.faltaRitmo > 0 ? (
                                <>
                                  {" "}
                                  · a{" "}
                                  <strong className="text-foreground tabular-nums">
                                    {num(i.faltaRitmo)}
                                  </strong>{" "}
                                  del ritmo
                                </>
                              ) : (
                                <span className="font-medium text-emerald-600"> · al ritmo ✓</span>
                              ))}
                          </>
                        ) : i.objetivo == null ? (
                          "Objetivo a definir"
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
  new Date(iso).toLocaleString("es-AR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Selector de cartera (abogado). Controlado desde Tablero diario; en Inicio maneja su propio estado. */

/** Metas chicas (menos de 1 %, como en la 111) se muestran con 2 decimales, igual que el Excel. */
const decs = (v: number | null | undefined) => (v != null && v < 0.01 ? 2 : 1);
export function SelectorCartera({
  carteras,
  valor,
  onChange,
}: {
  carteras: CarteraTablero[];
  valor: string;
  onChange: (c: string) => void;
}) {
  return (
    <div role="tablist" aria-label="Cartera" className="flex flex-wrap gap-2">
      {carteras.map(({ config: c, carga }) => {
        const activa = c.codigo === valor;
        return (
          <button
            key={c.codigo}
            role="tab"
            aria-selected={activa}
            onClick={() => onChange(c.codigo)}
            className={cn(
              "rounded-full border px-4 py-2 text-sm font-medium transition-colors",
              activa
                ? "border-primary bg-primary text-primary-foreground shadow"
                : "border-border bg-card hover:border-gold/60",
            )}
          >
            {nombreCartera(c)}
            {c.senior && (
              <span
                className={cn(
                  "ml-1.5 text-xs",
                  activa ? "text-primary-foreground/70" : "text-muted-foreground",
                )}
              >
                · {c.senior}
              </span>
            )}
            {!carga && (
              <span
                className={cn(
                  "ml-1.5 text-xs",
                  activa ? "text-primary-foreground/70" : "text-muted-foreground",
                )}
              >
                · sin datos
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function ComoVamos({
  compact = false,
  cartera,
  onCartera,
  defaultCartera,
}: {
  compact?: boolean;
  cartera?: string | undefined;
  onCartera?: ((c: string) => void) | undefined;
  /** Cartera que se muestra primero (en Inicio, la del usuario). */
  defaultCartera?: string | undefined;
}) {
  const { data: carteras = [], isLoading } = useQuery(tableroQuery);
  const [propia, setPropia] = useState<string | null>(null);
  const elegida = cartera ?? propia ?? defaultCartera ?? carteras[0]?.config.codigo ?? "";
  const data = carteras.find((x) => x.config.codigo === elegida) ?? carteras[0];
  const elegir = onCartera ?? setPropia;
  const c = data?.config ?? null;
  const conObjetivos = tieneObjetivos(c);
  const items = indicadores(data?.total ?? null, c, undefined, true);
  const dias = diasHabilesAlCierre();
  const ritmo = ritmoMes();
  const { data: fotos = [] } = useQuery(historialQuery);
  const avance = c ? avanceDesdeAnterior(fotos, c.codigo) : null;
  const conRitmo = items.filter((i) => i.ritmo !== "sin" && i.unidad === "cuentas");
  const alRitmo = conRitmo.filter((i) => i.ritmo === "al_dia").length;
  const nEquipos = data?.equipos.length ?? 0;
  const logrados = items.filter((i) => i.falta === 0).length;
  const premio = conPremio(c);
  const marca = premio ? ZONA_PREMIO : 1;
  const padron = padronInfo(c?.padron);
  const conDatos = items.filter((i) => i.avance != null);
  const general = conDatos.length
    ? conDatos.reduce((a, i) => a + Math.min(1, i.avance ?? 0), 0) / conDatos.length
    : null;
  const generalAnim = useCountUp(general ?? 0, 1200);
  const mensaje = (() => {
    if (!conObjetivos)
      return data?.carga ? "Objetivos a definir. Mientras tanto, así viene el equipo 👇" : null;
    if (!items.length || general == null) return null;
    if (logrados === items.length) return "¡Todas las metas cumplidas! Ahora a sostenerlo 🏆";
    const nombreDe = (clave: string) =>
      clave === "contacto"
        ? "contactos positivos"
        : clave === "pp"
          ? "planes de pago"
          : clave === "canceladas"
            ? "cancelaciones"
            : "cuentas con pago";
    if (!premio) {
      // Sin zona premio: se mide solo contra el objetivo al 100 %.
      const prox = items
        .filter((i) => i.unidad === "cuentas" && (i.falta ?? 0) > 0)
        .sort((a, b) => (a.falta ?? 0) - (b.falta ?? 0))[0];
      return prox
        ? `Estamos a ${num(prox.falta!)} ${nombreDe(prox.clave)} del objetivo. ¡Entre todos se puede! 💪`
        : null;
    }
    const cerca = items
      .filter((i) => i.unidad === "cuentas" && (i.faltaPremio ?? 0) > 0)
      .sort((a, b) => (a.faltaPremio ?? 0) - (b.faltaPremio ?? 0))[0];
    if (cerca)
      return `Estamos a ${num(cerca.faltaPremio!)} ${nombreDe(cerca.clave)} de la zona premio. ¡Entre todos se puede! 💪`;
    return "¡Estamos en zona premio! Cada gestión suma para llegar al 100% 🔥";
  })();

  return (
    <div className="space-y-5">
      {carteras.length > 1 && (
        <SelectorCartera carteras={carteras} valor={data?.config.codigo ?? ""} onChange={elegir} />
      )}
      <section className="ink-panel relative overflow-hidden p-6 md:p-8">
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            {c && (
              <p className="mb-4 inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-full border border-gold/40 bg-gold/10 px-3.5 py-1.5 text-xs font-medium text-gold-soft">
                <ClipboardList className="size-3.5" aria-hidden />
                <span className="font-semibold">{nombreCartera(c)}</span>
                {padron && (
                  <>
                    <span className="text-ink-foreground/50">·</span>
                    <span>{padron.nombre}</span>
                    <span className="text-ink-foreground/50">·</span>
                    <span>del {padron.fecha}</span>
                  </>
                )}
                {c.senior && (
                  <>
                    <span className="text-ink-foreground/50">·</span>
                    <span>Senior {c.senior}</span>
                  </>
                )}
              </p>
            )}
            <p className="eyebrow">
              {conObjetivos
                ? `Objetivos del equipo · ${c?.periodo ?? "N1"}`
                : "Seguimiento del equipo"}
            </p>
            <h2 className="mt-2 flex items-center gap-2 font-display text-3xl md:text-4xl">
              <Target className="size-7 text-gold" aria-hidden /> Cómo vamos
            </h2>
            <p className="mt-2 text-sm text-ink-foreground/70">
              {data?.carga?.uploaded_at
                ? `Actualizado ${fecha(data.carga.uploaded_at)} · ${num(data.total?.padron ?? 0)} cuentas · ${nEquipos} ${nEquipos === 1 ? "equipo" : "equipos"}`
                : isLoading
                  ? "Cargando…"
                  : "Todavía no se cargó el Excel de esta cartera"}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {dias != null && (
              <div className="rounded-xl border border-ink-foreground/15 bg-ink-foreground/[0.06] px-4 py-3">
                <p className="flex items-center gap-1.5 text-xs text-ink-foreground/70">
                  <CalendarClock className="size-3.5" aria-hidden /> Al cierre del{" "}
                  {finDeMes().toLocaleDateString("es-AR", { day: "numeric", month: "numeric" })}
                </p>
                <p className="font-display text-3xl font-bold leading-tight text-gold-soft tabular-nums">
                  {dias} <span className="text-base font-medium">días hábiles</span>
                </p>
              </div>
            )}
            {conObjetivos && items.length > 0 && (
              <div className="rounded-xl border border-ink-foreground/15 bg-ink-foreground/[0.06] px-4 py-3">
                <p className="text-xs text-ink-foreground/70">Metas logradas</p>
                <p className="font-display text-3xl font-bold leading-tight tabular-nums">
                  {logrados}
                  <span className="text-base font-medium text-ink-foreground/60">
                    {" "}
                    de {items.length}
                  </span>
                </p>
              </div>
            )}
            {c && (c.obj_ranking || c.ranking) && (
              <div className="rounded-xl border border-ink-foreground/15 bg-ink-foreground/[0.06] px-4 py-3">
                <p className="flex items-center gap-1.5 text-xs text-ink-foreground/70">
                  <Medal className="size-3.5" aria-hidden /> Ranking
                  {c.obj_ranking && ` · meta ${c.obj_ranking}`}
                </p>
                <p className="font-display text-3xl font-bold leading-tight">{c.ranking || "—"}</p>
              </div>
            )}
          </div>
        </div>
        {!conObjetivos && mensaje && (
          <p className="relative mt-6 text-base font-medium md:text-lg">{mensaje}</p>
        )}
        {conObjetivos && general != null && (
          <div className="relative mt-7">
            <div className="flex items-baseline justify-between gap-3">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Sparkles className="size-4 text-gold" aria-hidden /> Avance general hacia las metas
              </p>
              <p className="font-display text-2xl font-bold tabular-nums text-gold-soft">
                {Math.round(generalAnim * 100)}%
              </p>
            </div>
            <div className="relative mt-2 h-3 rounded-full bg-ink-foreground/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-gold/70 via-gold to-gold-soft shadow-[0_0_18px] shadow-gold/40"
                style={{ width: `${Math.min(100, generalAnim * 100)}%` }}
              />
              {premio && (
                <span
                  className="absolute -top-1 bottom-[-4px] w-px bg-ink-foreground/50"
                  style={{ left: `${ZONA_PREMIO * 100}%` }}
                  aria-hidden
                />
              )}
              {ritmo.fraccion > 0 && ritmo.fraccion < marca - 0.08 && (
                <span
                  className="absolute -top-1.5 bottom-[-6px] w-0.5 rounded bg-emerald-300"
                  style={{ left: `${ritmo.fraccion * 100}%` }}
                  aria-hidden
                />
              )}
            </div>
            <div className="relative mt-1 h-4 text-[11px] text-ink-foreground/60">
              {ritmo.fraccion > 0 && ritmo.fraccion < marca - 0.08 && (
                <span
                  className="absolute -translate-x-1/2 text-emerald-300"
                  style={{ left: `${ritmo.fraccion * 100}%` }}
                >
                  Hoy
                </span>
              )}
              {premio && (
                <span
                  className="absolute -translate-x-1/2"
                  style={{ left: `${ZONA_PREMIO * 100}%` }}
                >
                  Zona premio
                </span>
              )}
              <span className="absolute right-0">Meta</span>
            </div>
            {mensaje && <p className="mt-3 text-base font-medium md:text-lg">{mensaje}</p>}
          </div>
        )}
        {conObjetivos && conRitmo.length > 0 && (
          <p className="relative mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-foreground/80">
            <Gauge className="size-4 text-emerald-300" aria-hidden />
            <span>
              Día hábil <strong>{ritmo.diaHabil}</strong> de {ritmo.total}: a hoy el ritmo pide
              llevar el <strong>{Math.round(ritmo.fraccion * 100)}%</strong> de cada meta.
            </span>
            <span className="font-semibold text-emerald-300">
              {alRitmo === conRitmo.length
                ? "¡Vamos al ritmo en todo! 🙌"
                : `${alRitmo} de ${conRitmo.length} al ritmo`}
            </span>
          </p>
        )}
        {avance && (
          <p className="relative mt-3 inline-flex flex-wrap items-center gap-2 rounded-full bg-emerald-400/15 px-3.5 py-1.5 text-sm font-medium text-emerald-200">
            <TrendingUp className="size-4" aria-hidden /> Desde la carga del{" "}
            {fechaCorta(avance.desde)}: {textoAvance(avance)} 🎉
          </p>
        )}
      </section>

      <div
        className={cn(
          "stagger-children grid gap-4 sm:grid-cols-2",
          items.length > 4 ? "xl:grid-cols-5" : "xl:grid-cols-4",
        )}
      >
        {items.map((i) => (
          <Tarjeta
            key={i.clave}
            i={i}
            dias={dias}
            equipos={nEquipos}
            compacto={items.length > 4}
            premio={premio}
          />
        ))}
      </div>

      {c && data?.equipos.length ? <Equipos equipos={data.equipos} config={c} dias={dias} /> : null}

      {compact && (
        <Link
          to="/tablero"
          className="link-gold inline-flex items-center gap-1.5 text-sm font-medium"
        >
          Ver el tablero completo <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}
