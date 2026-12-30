import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BookOpenCheck,
  ArrowRight,
  BarChart3,
  MessagesSquare,
  CalendarRange,
  CheckCircle2,
  Copy,
  FileSearch,
  GraduationCap,
  Landmark,
  Layers,
  MonitorCog,
  Receipt,
  Repeat2,
  Send,
  ShieldAlert,
  XCircle,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { TuCapacitacion } from "@/components/tu-capacitacion";

export const Route = createFileRoute("/_authenticated/capacitacion")({
  head: () => ({
    meta: [
      { title: "Capacitación · Guía operativa — Portal del Estudio · Mansilla Garzón" },
      {
        name: "description",
        content:
          "Guía rápida de gestión de la cartera Naranja X: ventana de 3 meses, padrones N1–N3, lectura de deuda, carga espejo, Gestión de Mora, transferencias y tableros.",
      },
    ],
  }),
  component: Capacitacion,
});

const SECCIONES = [
  { id: "contexto", n: 1, titulo: "Contexto y ventana de 3 meses", icon: CalendarRange },
  { id: "padrones", n: 2, titulo: "Padrones N1, N2 y N3", icon: Layers },
  { id: "deuda", n: 3, titulo: "Lectura de deuda y Carga Espejo", icon: FileSearch },
  { id: "gm", n: 4, titulo: "Gestión de Mora y transferencias", icon: MonitorCog },
  { id: "tableros", n: 5, titulo: "Tableros diarios", icon: BarChart3 },
  { id: "protocolo", n: 6, titulo: "Protocolo de comunicación Naranja X", icon: MessagesSquare },
] as const;

const PILARES = [
  ["Empatía y respeto", "Puede estar pasando una dificultad económica. Nada de lenguaje amenazante, agresivo o culpabilizador."],
  ["Claridad", "Sin tecnicismos: cuánto debe, qué beneficio tiene, cuándo y cómo pagar."],
  ["Transparencia", "Montos, fechas, descuentos y consecuencias reales. Días y horarios de atención."],
  ["Solución", "Cómo resolverlo hoy: cuotas, descuentos, refinanciación."],
  ["Privacidad", "Nunca DNI ni apellido en los mensajes."],
];

const ESTRUCTURA = [
  ["Inicio", "Nombre propio y saludo cálido. Estudio + Naranja X. Sin mayúsculas ni negritas duras."],
  ["Motivo", "«Deuda vencida», «cuenta en mora», «en nuestro estudio jurídico». Sin culpas."],
  ["Propuesta", "1 o 2 opciones, con plazos. Dejá margen para seguir negociando."],
  ["Urgencia sin amenaza", "«Si hacés un compromiso de pago hoy, evitás que tu deuda se incremente.»"],
  ["Cierre", "«¿En qué horario podemos charlar?» «Estoy para ayudarte.» Días y horarios de atención."],
];

const SI = ["Beneficio", "Alternativas", "Cuotas", "Descuento / bonificación", "Libre deuda", "Instancia legal", "Instancia judicial", "Vía legal", "Reclamo judicial", "Juicio", "Gestión extrajudicial", "Evitar una instancia más grave", "Recuperá tu calificación crediticia", "¿Cuáles son tus fechas de cobro?"];
const NO = ["Embargo (de bienes o sueldo)", "Inhibición / inhibiciones", "Medidas cautelares", "Bienes registrables", "Traba de bienes", "Afectación o retención de haberes", "Cobro forzoso", "Solicitud de ejecución", "Avisos a empleadores o familiares", "Notificaciones a terceros", "Fraude / estafa", "Rebeldía", "Policía federal", "Multa", "Bloqueo de billeteras", "Citar leyes, artículos o ministerios", "«No manifiesta voluntad de pago»"];

const OBJECIONES = [
  ["No puedo pagar ese monto", "Entendemos tu situación. ¿De cuánto dinero disponés hoy para que busquemos una refinanciación que se adapte a tu presupuesto?"],
  ["Desconozco la deuda / Ya pagué", "Gracias por avisarnos. Te pedimos por favor el comprobante o te guiamos para verificar el estado de tu cuenta."],
  ["No soy la persona que buscan", "Disculpá las molestias. Vamos a actualizar ahora la base para no volver a contactarte a este número."],
];

function Seccion({ id, n, titulo, icon: Icon, children }: { id: string; n: number; titulo: string; icon: typeof Layers; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28 space-y-4">
      <h2 className="flex items-center gap-3 font-display text-2xl md:text-3xl">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{n}</span>
        <Icon className="size-6 text-gold" aria-hidden />
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full bg-secondary px-3 py-1 text-xs font-medium", className)}>{children}</span>;
}

function Clave({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm">
      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

const PADRONES = [
  {
    n: "N1",
    mes: "Mes 1 · Recién ingresado",
    prioridad: "Prioridad máxima",
    tono: "from-rose-500 to-rose-600",
    puntos: ["Estrategia poco flexible.", "Buscar cerrar en 1 solo pago o hasta 3 cuotas."],
  },
  {
    n: "N2",
    mes: "Mes 2",
    prioridad: "Prioridad media",
    tono: "from-amber-500 to-amber-600",
    puntos: ["Seguimiento activo de contactos y promesas.", "Planes intermedios."],
  },
  {
    n: "N3",
    mes: "Mes 3 · Cierre / salida",
    prioridad: "Prioridad de rescate",
    tono: "from-sky-500 to-sky-600",
    puntos: [
      "Rescatar la cuenta antes de que venza el plazo.",
      "Mayor flexibilidad en cuotas.",
      "Quitas de intereses o descuentos autorizados.",
    ],
  },
];

const PASOS_TRANSFERENCIA = [
  { t: "Validar el comprobante", d: "Revisar que la transferencia sea real y que el monto y la fecha coincidan." },
  {
    t: "Cargar de inmediato en el Drive de transferencias",
    d: "DNI del titular · fecha exacta · monto exacto · DNI del transferente (si paga un tercero o familiar) · gestor.",
  },
  { t: "Vinculación automática", d: "Se asocian solos el padrón y el abogado (A1135 o A1142)." },
  { t: "Procesamiento en Naranja X", d: "El pago se registra en Abogados Naranja X." },
  {
    t: "Importación interna a GM",
    d: "Se refleja en la solapa Económicos, con novedad Mensa y carga espejo si corresponde.",
  },
];

function Capacitacion() {
  return (
    <div className="space-y-10">
      <header className="ink-panel relative overflow-hidden p-7 md:p-10">
        <p className="eyebrow">Capacitación · Guía operativa</p>
        <h1 className="mt-4 flex items-center gap-3 font-display text-3xl md:text-4xl">
          <GraduationCap className="size-8 text-gold" aria-hidden /> Cómo gestionamos la cartera Naranja X
        </h1>
        <p className="mt-3 max-w-3xl text-sm text-ink-foreground/75 md:text-base">
          Estudio Jurídico Mansilla Garzón &amp; Asoc. es mandatario extrajudicial de Tarjeta Naranja S.A. / Naranja X.
          Esta guía resume lo esencial para el día a día: qué reclamamos, cómo priorizamos y cómo cargamos cada acuerdo.
        </p>
        <nav aria-label="Secciones de la guía" className="mt-6 flex flex-wrap gap-2">
          {SECCIONES.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="inline-flex items-center gap-2 rounded-full border border-ink-foreground/20 bg-ink-foreground/[0.06] px-3.5 py-1.5 text-sm font-medium transition-all hover:-translate-y-0.5 hover:border-gold/60 hover:text-gold-soft"
            >
              <span className="text-xs text-gold">{s.n}</span> {s.titulo}
            </a>
          ))}
        </nav>
      </header>

      {/* Tus lecturas: checklist, qué leer ahora y ruta de inducción (antes en el Inicio) */}
      <section id="tus-lecturas" className="scroll-mt-24 space-y-6">
        <h2 className="flex items-center gap-3 font-display text-2xl md:text-3xl">
          <BookOpenCheck className="size-6 text-primary" aria-hidden /> Tus lecturas y ruta de inducción
        </h2>
        <TuCapacitacion />
      </section>

      {/* 1. Contexto */}
      <Seccion {...SECCIONES[0]}>
        <div className="grid gap-4 lg:grid-cols-2">
          <article className="surface p-5">
            <h3 className="font-semibold">¿Qué cuentas llegan al estudio?</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Tarjetas con <strong className="text-foreground">3 a 4 resúmenes vencidos</strong>, después de la etapa de cobranza directa de Naranja X.
            </p>
            <h3 className="mt-4 font-semibold">¿Qué reclamamos?</h3>
            <p className="mt-1 text-sm text-muted-foreground">La deuda consolidada total:</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["Resúmenes vencidos", "Cuotas futuras por vencer", "Intereses financieros", "Intereses punitorios", "IVA", "Honorarios del estudio", "IVA de honorarios"].map((x) => (
                <Chip key={x}>{x}</Chip>
              ))}
            </div>
          </article>
          <article className="surface p-5">
            <h3 className="font-semibold">Ventana de recupero: 3 meses como máximo</h3>
            <div className="relative mb-5 mt-5">
              <div className="absolute left-[12.5%] right-[12.5%] top-[22px] h-0.5 bg-gradient-to-r from-rose-300 via-amber-300 to-sky-300" aria-hidden />
              <ol className="relative grid grid-cols-4 gap-2 text-center text-xs">
                {[
                  ["Mes 1", "N1", "bg-rose-500"],
                  ["Mes 2", "N2", "bg-amber-500"],
                  ["Mes 3", "N3", "bg-sky-500"],
                  ["Salida", "Fin", "bg-muted-foreground"],
                ].map(([m, n, c]) => (
                  <li key={m} className="space-y-1.5">
                    <span className={cn("mx-auto grid size-11 place-items-center rounded-full font-display text-sm font-bold text-white ring-4 ring-card", c)}>{n}</span>
                    <span className="block font-medium">{m}</span>
                  </li>
                ))}
              </ol>
            </div>
            <Clave>Cada cuenta tiene 3 meses para recuperarse. Después sale de la cartera del estudio.</Clave>
          </article>
        </div>
      </Seccion>

      {/* 2. Padrones */}
      <Seccion {...SECCIONES[1]}>
        <div className="grid gap-4 md:grid-cols-3">
          {PADRONES.map((p) => (
            <article key={p.n} className="surface surface-lift overflow-hidden">
              <div className={cn("bg-gradient-to-br px-5 py-4 text-white", p.tono)}>
                <p className="font-display text-3xl font-bold">{p.n}</p>
                <p className="text-sm opacity-90">{p.mes}</p>
              </div>
              <div className="p-5">
                <Chip className="bg-primary/10 text-primary">{p.prioridad}</Chip>
                <ul className="mt-3 space-y-2 text-sm">
                  {p.puntos.map((x) => (
                    <li key={x} className="flex gap-2">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden /> {x}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </Seccion>

      {/* 3. Lectura de deuda */}
      <Seccion {...SECCIONES[2]}>
        <div className="grid gap-4 lg:grid-cols-2">
          <article className="surface p-5">
            <p className="flex items-center gap-2 font-semibold">
              <Receipt className="size-4 text-primary" aria-hidden /> Liquidación consolidada
              <code className="rounded bg-secondary px-1.5 py-0.5 text-xs">Producto.asp</code>
            </p>
            <p className="mt-2 text-sm text-muted-foreground">El desglose completo de lo que se reclama:</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["Capital", "Intereses", "Honorarios", "IVA", "Total exigible"].map((x) => (
                <Chip key={x} className="bg-emerald-500/10 text-emerald-800">{x}</Chip>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Usala para informar el total de la deuda.</p>
          </article>
          <article className="surface p-5">
            <p className="flex items-center gap-2 font-semibold">
              <FileSearch className="size-4 text-primary" aria-hidden /> Detalle de cupones
            </p>
            <p className="mt-2 text-sm text-muted-foreground">Solo los consumos puros reclamados:</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["Compras", "Planes anteriores", "Comisiones", "Impuesto de sellos"].map((x) => (
                <Chip key={x}>{x}</Chip>
              ))}
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <XCircle className="size-3.5 text-rose-500" aria-hidden /> No incluye intereses ni honorarios.
            </p>
          </article>
        </div>

        <h3 className="pt-2 font-display text-xl">En Abogados Naranja X</h3>
        <div className="grid gap-4 lg:grid-cols-2">
          <article className="surface p-5">
            <p className="flex items-center gap-2 font-semibold">
              <Repeat2 className="size-4 text-violet-600" aria-hidden /> Refinanciaciones
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Planes en cuotas. El total del plan es mayor al capital inicial.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {["Emitir documento", "Reformular plan", "Anular"].map((x) => (
                <Chip key={x} className="bg-violet-500/10 text-violet-800">{x}</Chip>
              ))}
            </div>
          </article>
          <article className="surface p-5">
            <p className="flex items-center gap-2 font-semibold">
              <Landmark className="size-4 text-emerald-600" aria-hidden /> Pagos
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Extrajudiciales cancelatorios: un único pago, o con quita.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {["Ver pagos procesados", "Reimprimir recibos", "Solicitar anulaciones"].map((x) => (
                <Chip key={x} className="bg-emerald-500/10 text-emerald-800">{x}</Chip>
              ))}
            </div>
          </article>
        </div>

        <article className="rounded-2xl border-2 border-primary bg-primary/[0.04] p-5 md:p-6">
          <p className="flex items-center gap-2 font-display text-xl">
            <Copy className="size-5 text-primary" aria-hidden /> Regla de Carga Espejo
          </p>
          <p className="mt-2 text-sm">
            Abogados Naranja X y Gestión de Mora <strong>no se sincronizan solos</strong>. Todo acuerdo se carga{" "}
            <strong>igual</strong> en la solapa <strong>Económicos</strong> de GM:
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Dato</th>
                  <th className="py-2 pr-3 font-medium">Abogados Naranja X</th>
                  <th className="py-2 pr-3 font-medium">GM · Económicos</th>
                  <th className="py-2 font-medium">Ejemplo</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Importe de cuota", "Cuota Original", "Importe de la cuota", "$ 145.700"],
                  ["Cantidad de cuotas", "Cuotas", "Cantidad de cuotas", "1"],
                  ["Primer vencimiento", "Fecha Vto. de la cuota 1", "1º Vencimiento", "15/09/2026"],
                  ["Día de pago", "Fecha de vencimiento de cada cuota", "El ___ de cada mes", "15"],
                ].map(([d, nx, gm, ej]) => (
                  <tr key={d} className="border-b border-border/60 last:border-0">
                    <td className="py-2.5 pr-3 font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="size-4 text-emerald-600" aria-hidden /> {d}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{nx}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{gm}</td>
                    <td className="py-2.5 font-semibold tabular-nums">{ej}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Si un dato no coincide entre los dos sistemas, el acuerdo queda mal cargado: revisalo antes de cerrar la gestión.
          </p>
        </article>
      </Seccion>

      {/* 4. GM y transferencias */}
      <Seccion {...SECCIONES[3]}>
        <div className="grid gap-4 md:grid-cols-3">
          <article className="surface p-5">
            <p className="font-semibold">Solapa General</p>
            <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
              <li>Teléfonos con formato <code className="rounded bg-secondary px-1 text-foreground">549…</code></li>
              <li>
                Novedades <Chip className="ml-1 py-0.5">Mensa</Chip> <Chip className="py-0.5">Propue</Chip>
              </li>
              <li>Próxima gestión y Situación de la cuenta.</li>
            </ul>
          </article>
          <article className="surface p-5">
            <p className="font-semibold">Solapa Mailing/Telemora</p>
            <p className="mt-2 text-sm text-muted-foreground">Historial de envíos y mensajes a la cuenta, con el usuario que los hizo.</p>
          </article>
          <article className="surface p-5">
            <p className="font-semibold">Solapa Económicos</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Plan de pago, cuotas y cobros. Acá va la <strong className="text-foreground">carga espejo</strong> de cada acuerdo.
            </p>
          </article>
        </div>
        <article className="surface p-5">
          <p className="font-semibold">Combinaciones de Próxima gestión y Situación</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {["Ingreso Nuevo", "Segunda Vuelta", "Contactar Seguimiento", "Prioridad Alta", "Acuerdo Vigente", "Gestión Especial"].map((x) => (
              <Chip key={x} className="bg-primary/10 px-3.5 py-1.5 text-sm text-primary">{x}</Chip>
            ))}
          </div>
        </article>

        <h3 className="flex items-center gap-2 pt-2 font-display text-xl">
          <Send className="size-5 text-gold" aria-hidden /> Circuito de transferencias
        </h3>
        <ol className="grid gap-3 md:grid-cols-5">
          {PASOS_TRANSFERENCIA.map((p, i) => (
            <li key={p.t} className="surface relative p-4">
              <span className="grid size-8 place-items-center rounded-full bg-gold font-bold text-ink">{i + 1}</span>
              <p className="mt-3 font-semibold leading-snug">{p.t}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">{p.d}</p>
              {i < PASOS_TRANSFERENCIA.length - 1 && (
                <ArrowRight className="absolute -right-3 top-1/2 z-10 hidden size-5 -translate-y-1/2 rounded-full bg-background text-gold md:block" aria-hidden />
              )}
            </li>
          ))}
        </ol>
        <Clave>
          Cargá la transferencia <strong>en el momento</strong>, con fecha y monto exactos. Si paga un tercero o un familiar,
          sumá el DNI de quien transfiere.
        </Clave>
      </Seccion>

      {/* 5. Tableros */}
      <Seccion {...SECCIONES[4]}>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["Tablero de control general Tarjeta Naranja", "La foto general de la cartera y sus objetivos."],
            ["Tablero padrones activos · medición", "Seguimiento de los padrones N1, N2 y N3 en curso."],
            ["Tablero Naranja llamadas positivas y gestión especial", "Contactos positivos y cuentas en gestión especial."],
          ].map(([t, d]) => (
            <article key={t} className="surface surface-lift p-5">
              <BarChart3 className="size-5 text-primary" aria-hidden />
              <p className="mt-2 font-semibold leading-snug">{t}</p>
              <p className="mt-1.5 text-sm text-muted-foreground">{d}</p>
            </article>
          ))}
        </div>
        <Link to="/tablero" className="link-gold inline-flex items-center gap-1.5 text-sm font-medium">
          Ver «Cómo vamos» en el Tablero diario del portal <ArrowRight className="size-4" aria-hidden />
        </Link>
      </Seccion>

      {/* 6. Protocolo */}
      <Seccion {...SECCIONES[5]}>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Guía oficial de Naranja X para mora tardía. La premisa: <strong className="text-foreground">ayudar al cliente a regularizar, no intimidarlo ni estigmatizarlo</strong>.
          Aplica a WhatsApp, Chattigo, email, SMS y llamadas.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {PILARES.map(([t, d]) => (
            <article key={t} className="surface p-4">
              <p className="font-semibold">{t}</p>
              <p className="mt-1 text-xs text-muted-foreground">{d}</p>
            </article>
          ))}
        </div>

        <h3 className="pt-2 font-display text-xl">Cómo se arma cada mensaje</h3>
        <ol className="grid gap-3 md:grid-cols-5">
          {ESTRUCTURA.map(([t, d], i) => (
            <li key={t} className="surface p-4">
              <span className="grid size-8 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
              <p className="mt-2 font-semibold">{t}</p>
              <p className="mt-1 text-xs text-muted-foreground">{d}</p>
            </li>
          ))}
        </ol>

        <div className="grid gap-4 lg:grid-cols-2">
          <article className="surface p-5">
            <p className="flex items-center gap-2 font-semibold text-emerald-700">
              <CheckCircle2 className="size-4" aria-hidden /> Sí se puede decir
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {SI.map((x) => <Chip key={x} className="bg-emerald-500/10 text-emerald-800">{x}</Chip>)}
            </div>
          </article>
          <article className="surface p-5">
            <p className="flex items-center gap-2 font-semibold text-rose-700">
              <XCircle className="size-4" aria-hidden /> Nunca decir
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {NO.map((x) => <Chip key={x} className="bg-rose-500/10 text-rose-800">{x}</Chip>)}
            </div>
          </article>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <article className="surface p-5">
            <p className="font-semibold">Llamadas</p>
            <p className="mt-1.5 text-sm text-muted-foreground">Validá que hablás con el titular antes de mencionar la deuda. Nunca dejes mensajes a familiares ni empleadores.</p>
          </article>
          <article className="surface p-5">
            <p className="font-semibold">WhatsApp</p>
            <p className="mt-1.5 text-sm text-muted-foreground">Informá siempre días y horarios de atención. Respondé dentro de las <strong className="text-foreground">2 horas</strong>.</p>
          </article>
          <article className="surface p-5">
            <p className="font-semibold">Email</p>
            <p className="mt-1.5 text-sm text-muted-foreground">Sin mayúsculas, sin «¡¡!!» y sin «URGENTE», «ULTIMÁTUM» o «LEGAL» en el asunto. Preferí «descuento» a «quita».</p>
          </article>
        </div>

        <h3 className="pt-2 font-display text-xl">Objeciones frecuentes</h3>
        <div className="grid gap-3 md:grid-cols-3">
          {OBJECIONES.map(([o, r]) => (
            <article key={o} className="surface p-4">
              <p className="text-sm font-semibold">«{o}»</p>
              <p className="mt-2 rounded-lg bg-secondary/70 px-3 py-2 text-sm">{r}</p>
            </article>
          ))}
        </div>
        <Clave>
          Las plantillas del Plantillero tienen que respetar este protocolo. Si una plantilla no encaja con un caso, adaptala con estas pautas antes de enviarla.
        </Clave>
        <Link
          to="/article/$slug"
          params={{ slug: "protocolo-tono-naranja-x" }}
          className="link-gold inline-flex items-center gap-1.5 text-sm font-medium"
        >
          Leer el protocolo completo (lectura obligatoria) <ArrowRight className="size-4" aria-hidden />
        </Link>
      </Seccion>

      <p className="border-t border-border pt-6 text-sm text-muted-foreground">
        ¿Buscás un manual completo? Están en{" "}
        <Link to="/browse" className="link-gold font-medium">Manuales</Link>.
      </p>
    </div>
  );
}
