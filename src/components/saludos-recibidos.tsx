import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Gift } from "lucide-react";

import { fichaQuery } from "@/lib/staff";
import { celebrar } from "@/lib/celebrar";
import { hoyCba, saludosRecibidosQuery } from "@/lib/saludos";

/**
 * Muro de saludos en el Inicio del cumpleañero: aparece el día del cumpleaños (según su ficha)
 * y hasta 7 días después si recibió saludos. Muestra todos, del más reciente al más antiguo.
 */
export function SaludosRecibidos() {
  const { data: saludos = [] } = useQuery(saludosRecibidosQuery);
  const { data: ficha = null } = useQuery(fichaQuery);
  const hoy = hoyCba();
  const esHoy = !!ficha?.birth_day && !!ficha.birth_month && +hoy.slice(5, 7) === ficha.birth_month && +hoy.slice(8, 10) === ficha.birth_day;
  const visible = esHoy || saludos.length > 0;

  // Un festejo por día al entrar, el día del cumpleaños.
  useEffect(() => {
    if (!esHoy) return;
    const k = `mg-festejo-${hoy}`;
    try {
      if (localStorage.getItem(k)) return;
      localStorage.setItem(k, "1");
    } catch {
      /* sin almacenamiento: festejamos igual */
    }
    const t = window.setTimeout(celebrar, 600);
    return () => window.clearTimeout(t);
  }, [esHoy, hoy]);

  if (!visible) return null;
  const nombre = (ficha?.first_name || ficha?.full_name || "").trim().split(" ")[0];

  return (
    <section className="relative overflow-hidden rounded-2xl border-2 border-gold/60 bg-gradient-to-br from-gold/15 via-card to-rose-500/[0.06] p-6 shadow-[0_10px_30px_-12px_rgba(212,175,55,0.45)]">
      <span aria-hidden className="pointer-events-none absolute -right-4 -top-6 select-none text-8xl opacity-15">🎈</span>
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gold">Tu cumpleaños</p>
      <h2 className="mt-1 font-display text-2xl md:text-3xl">
        {esHoy ? `¡Feliz cumpleaños${nombre ? `, ${nombre}` : ""}! 🎂` : "Tus saludos de cumpleaños 🎂"}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {saludos.length === 0
          ? "Todo el equipo te desea un gran día. Acá van a aparecer los saludos que te dejen."
          : `Recibiste ${saludos.length} ${saludos.length === 1 ? "saludo" : "saludos"} del equipo.`}
      </p>

      {saludos.length > 0 && (
        <ul className="mt-5 grid gap-3 md:grid-cols-2">
          {saludos.map((s) => (
            <li key={s.id} className="rounded-xl border border-border bg-card/90 p-4 shadow-sm">
              <p className="whitespace-pre-line text-[15px] leading-relaxed">{s.mensaje}</p>
              <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="grid size-6 place-items-center rounded-full bg-primary/10 text-primary">
                  <Gift className="size-3.5" aria-hidden />
                </span>
                <span className="font-medium text-foreground">{s.autor_nombre ?? "Alguien del equipo"}</span>
                <span>·</span>
                <span>
                  {new Date(s.created_at).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
