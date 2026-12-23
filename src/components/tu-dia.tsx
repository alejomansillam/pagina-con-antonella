import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Gauge, Megaphone, Palmtree, PartyPopper, TrendingUp, Users } from "lucide-react";

import { annQuery } from "@/components/announcements-board";
import { nombrePila } from "@/components/vacaciones-aviso";
import { isoDate } from "@/lib/feriados";
import { collectBirthdays, fichaQuery, isToday, staffDirectoryQuery } from "@/lib/staff";
import {
  avanceDesdeAnterior,
  finDeMes,
  historialQuery,
  indicadores,
  miEquipoQuery,
  nombreCartera,
  num,
  ritmoMes,
  tableroQuery,
} from "@/lib/tablero";
import { vacacionesEnVivo } from "@/lib/vacations.functions";

const chip =
  "inline-flex items-center gap-1.5 rounded-full border border-ink-foreground/15 bg-ink-foreground/[0.07] px-3 py-1.5 text-xs font-medium";

/**
 * Resumen rápido del día para Inicio, sin carga manual: equipo y cartera (por el usuario de GM),
 * días hábiles al cierre, cómo va el equipo frente al ritmo y lo del día (cumpleaños, vacaciones, aviso).
 */
export function TuDia() {
  const { data: yo } = useQuery(miEquipoQuery);
  const { data: carteras = [] } = useQuery(tableroQuery);
  const { data: fotos = [] } = useQuery(historialQuery);
  const { data: staff = [] } = useQuery(staffDirectoryQuery);
  const { data: ficha = null } = useQuery(fichaQuery);
  const { data: avisos = [] } = useQuery(annQuery);
  const leerVacaciones = useServerFn(vacacionesEnVivo);
  const { data: vacaciones = [] } = useQuery({
    queryKey: ["vacaciones_en_vivo"],
    queryFn: () => leerVacaciones(),
    staleTime: 10 * 60_000,
    retry: false,
  });

  const ritmo = ritmoMes();
  const cartera = yo ? carteras.find((c) => c.config.codigo === yo.cartera) : undefined;
  const fila = cartera?.equipos.find((e) => e.equipo === yo?.equipo) ?? null;
  const objs = fila && cartera ? indicadores(fila, cartera.config, ritmo.fraccion, cartera.equipos.length === 1).filter((i) => i.unidad === "cuentas" && i.ritmo !== "sin") : [];
  const alRitmo = objs.filter((i) => i.ritmo === "al_dia").length;
  const avance = yo ? avanceDesdeAnterior(fotos, yo.cartera, yo.equipo ?? "") : null;

  const hoy = isoDate(new Date());
  const cumples = collectBirthdays(staff, ficha).filter((b) => isToday(b));
  const deVacaciones = vacaciones.filter((v) => v.start_date <= hoy && hoy < v.end_date);
  const vuelven = vacaciones.filter((v) => v.end_date === hoy);
  const aviso = avisos.find((a) => a.level === "urgente") ?? avisos[0];

  const hoyItems: { icon: typeof PartyPopper; texto: string }[] = [
    ...cumples.map((b) => ({ icon: PartyPopper, texto: `¡Hoy cumple ${b.name}! Saludalo 🎂` })),
    ...vuelven.map((v) => ({ icon: Palmtree, texto: `Vuelve ${nombrePila(v.person_name)} de vacaciones. ¡Bienvenida/o! 👋` })),
    ...(deVacaciones.length
      ? [{ icon: Palmtree, texto: `De vacaciones: ${deVacaciones.map((v) => nombrePila(v.person_name)).join(", ")} 🏖️` }]
      : []),
    ...(aviso ? [{ icon: Megaphone, texto: `Novedad: ${aviso.title}` }] : []),
  ];

  return (
    <div className="relative mt-5 space-y-3">
      <div className="flex flex-wrap gap-2">
        {yo && (
          <span className={chip}>
            <Users className="size-3.5 text-gold" aria-hidden />
            {yo.equipo ?? "Tu equipo"} · {cartera ? nombreCartera(cartera.config) : `Abogado ${yo.cartera}`}
          </span>
        )}
        <span className={chip}>
          <CalendarClock className="size-3.5 text-gold" aria-hidden />
          {ritmo.restantes} {ritmo.restantes === 1 ? "día hábil" : "días hábiles"} al cierre del {finDeMes().toLocaleDateString("es-AR", { day: "numeric", month: "numeric" })}
        </span>
        {objs.length > 0 && (
          <span className={chip}>
            <Gauge className="size-3.5 text-emerald-300" aria-hidden />
            {alRitmo === objs.length ? "Tu equipo va al ritmo del mes 🙌" : `Tu equipo va al ritmo en ${alRitmo} de ${objs.length}`}
          </span>
        )}
        {avance && avance.positivos > 0 && (
          <span className={`${chip} border-emerald-300/30 text-emerald-200`}>
            <TrendingUp className="size-3.5" aria-hidden /> +{num(avance.positivos)} positivos del equipo desde la última carga
          </span>
        )}
        {!yo && !ficha?.gm_username && (
          <Link to="/perfil" className={`${chip} hover:border-gold/60`}>
            <Users className="size-3.5" aria-hidden /> Cargá tu usuario de GM en Mi ficha para ver tu equipo
          </Link>
        )}
      </div>
      {hoyItems.length > 0 && (
        <ul className="space-y-1 text-sm text-ink-foreground/85">
          {hoyItems.slice(0, 4).map((h, i) => (
            <li key={i} className="flex items-start gap-2">
              <h.icon className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
              <span>{h.texto}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
