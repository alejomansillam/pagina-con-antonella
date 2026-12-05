import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Palmtree, PlaneLanding, PlaneTakeoff } from "lucide-react";

import { vacacionesEnVivo } from "@/lib/vacations.functions";
import { isoDate } from "@/lib/feriados";

/** «REY MORIANA» → «Moriana Rey» (la planilla viene como APELLIDO NOMBRE). */
export function nombrePila(raw: string) {
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  const p = raw.replace(/\s+/g, " ").trim().split(" ").map(cap);
  return p.length > 1 ? [...p.slice(1), p[0]].join(" ") : (p[0] ?? "");
}

const dia = (iso: string) =>
  new Date(iso + "T12:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "numeric" });

const masDias = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00");
  d.setDate(d.getDate() + n);
  return isoDate(d);
};

/**
 * Aviso en Novedades armado con la planilla de vacaciones en vivo:
 * quién está de vacaciones hoy (con saludo), quién vuelve hoy y quién sale en los próximos 14 días.
 * La fecha de fin de la planilla es la de regreso.
 */
export function VacacionesAviso() {
  const leer = useServerFn(vacacionesEnVivo);
  const { data = [] } = useQuery({
    queryKey: ["vacaciones_en_vivo"],
    queryFn: () => leer(),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const hoy = isoDate(new Date());
  const tope = masDias(hoy, 14);
  const ahora = data.filter((v) => v.start_date <= hoy && hoy < v.end_date);
  const vuelven = data.filter((v) => v.end_date === hoy);
  const proximas = data
    .filter((v) => v.start_date > hoy && v.start_date <= tope)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  if (!ahora.length && !vuelven.length && !proximas.length) return null;

  return (
    <div className="space-y-2.5 rounded-xl border border-gold/40 bg-gradient-to-br from-gold/10 via-card to-card p-4">
      {ahora.map((v) => (
        <p key={`a-${v.person_name}-${v.start_date}`} className="flex items-start gap-2.5 text-sm">
          <Palmtree className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden />
          <span>
            <strong>{nombrePila(v.person_name)}</strong> está de vacaciones y vuelve el {dia(v.end_date)}.{" "}
            ¡Que las disfrutes mucho, {nombrePila(v.person_name).split(" ")[0]}! 🏖️☀️
          </span>
        </p>
      ))}
      {vuelven.map((v) => (
        <p key={`v-${v.person_name}-${v.end_date}`} className="flex items-start gap-2.5 text-sm">
          <PlaneLanding className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden />
          <span>
            Hoy vuelve <strong>{nombrePila(v.person_name)}</strong>. ¡Bienvenida/o de vuelta, te extrañamos! 👋
          </span>
        </p>
      ))}
      {proximas.length > 0 && (
        <div className="flex items-start gap-2.5 text-sm">
          <PlaneTakeoff className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
          <div>
            <p className="font-medium">Próximas vacaciones</p>
            <ul className="mt-1 space-y-0.5 text-muted-foreground">
              {proximas.map((v) => (
                <li key={`p-${v.person_name}-${v.start_date}`}>
                  <strong className="text-foreground">{nombrePila(v.person_name)}</strong>
                  {v.team && ` (${v.team})`} sale el {dia(v.start_date)} y vuelve el {dia(v.end_date)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
