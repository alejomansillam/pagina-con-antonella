import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Target } from "lucide-react";

import { cn } from "@/lib/utils";
import { indicadores, pct, tableroQuery, type Estado } from "@/lib/tablero";

const COLOR: Record<Estado, string> = {
  ok: "bg-emerald-500",
  cerca: "bg-amber-500",
  bajo: "bg-rose-500",
  sin: "bg-muted-foreground/30",
};

const fecha = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function ComoVamos({ compact = false }: { compact?: boolean }) {
  const { data, isLoading } = useQuery(tableroQuery);
  const c = data?.config ?? null;
  const items = indicadores(data?.total ?? null, c);

  return (
    <section className="surface p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Objetivos del equipo · {c?.periodo ?? "N1"}</p>
          <h2 className="mt-1 flex items-center gap-2 font-display text-2xl">
            <Target className="size-5 text-gold" aria-hidden /> Cómo vamos
          </h2>
        </div>
        <p className="text-xs text-muted-foreground">
          {data?.carga?.uploaded_at
            ? `Actualizado ${fecha(data.carga.uploaded_at)} · ${data.total?.padron.toLocaleString("es-AR") ?? 0} cuentas`
            : isLoading
              ? "Cargando…"
              : "Todavía no se cargó el tablero del día"}
        </p>
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Objetivo</th>
              <th className="py-2 pr-3 font-medium">Al final del {c?.periodo ?? "N1"}</th>
              <th className="py-2 pr-3 text-right font-medium">Vamos</th>
              <th className="py-2 text-right font-medium">Falta</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.clave} className="border-b border-border/60 last:border-0">
                <td className="py-2.5 pr-3 font-semibold tabular-nums">{pct(i.objetivo)}</td>
                <td className="py-2.5 pr-3">
                  {i.nombre}
                  <div className="mt-1.5 h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={cn("h-full rounded-full transition-all duration-700", COLOR[i.estado])}
                      style={{ width: `${Math.min(100, ((i.vamos ?? 0) / i.objetivo) * 100)}%` }}
                    />
                  </div>
                </td>
                <td className="py-2.5 pr-3 text-right tabular-nums">
                  <span className="inline-flex items-center gap-2">
                    <span className={cn("size-2 rounded-full", COLOR[i.estado])} aria-hidden />
                    {pct(i.vamos, 2)}
                  </span>
                </td>
                <td className={cn("py-2.5 text-right tabular-nums", i.falta === "Cumplido" ? "text-emerald-600" : "text-rose-600")}>
                  {i.falta}
                </td>
              </tr>
            ))}
            {c && (
              <tr>
                <td className="py-2.5 pr-3 font-semibold">{c.obj_ranking}</td>
                <td className="py-2.5 pr-3">Ranking</td>
                <td className="py-2.5 pr-3 text-right">{c.ranking || "—"}</td>
                <td />
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {!compact && data?.equipos.length ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {data.equipos.map((e) => {
            const eq = indicadores(e, c).slice(0, 3);
            return (
              <div key={e.nombre} className="rounded-xl border border-border bg-card p-4">
                <p className="font-semibold">{e.nombre}</p>
                <p className="text-xs text-muted-foreground">{e.padron.toLocaleString("es-AR")} cuentas</p>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {eq.map((i) => (
                    <li key={i.clave} className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">{i.nombre.replace("Cuentas con ", "")}</span>
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <span className={cn("size-2 rounded-full", COLOR[i.estado])} aria-hidden />
                        {pct(i.vamos)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}

      {compact && (
        <Link to="/tablero" className="link-gold mt-4 inline-flex items-center gap-1.5 text-sm font-medium">
          Ver tablero por equipo <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
    </section>
  );
}
