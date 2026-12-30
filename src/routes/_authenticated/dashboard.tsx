import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ExternalLink,
  CalendarDays,
  TrendingUp,
  UserRound,
  Users,
  BookOpen,
} from "lucide-react";

import {
  articlesQuery,
  bookmarksQuery,
  profileQuery,
} from "@/lib/kb";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SystemsHub } from "@/components/systems-hub";
import { AnnouncementsBoard } from "@/components/announcements-board";
import { BirthdayPanel } from "@/components/birthday-panel";
import { SaludosRecibidos } from "@/components/saludos-recibidos";
import { PADRONES } from "@/components/brand";
import { collectBirthdays, fichaQuery, staffDirectoryQuery, upcomingBirthdays } from "@/lib/staff";
import { ComoVamos } from "@/components/como-vamos";
import { TuDia } from "@/components/tu-dia";
import { miEquipoQuery } from "@/lib/tablero";
import { BankAccounts } from "@/components/bank-accounts";
import { OfficialLines } from "@/components/official-lines";
import { ResenasInicio } from "@/components/resenas";
import { KudosWall } from "@/components/kudos-wall";
import { Gallery } from "@/components/gallery";
import { Seccion } from "@/components/seccion";
import { BotonSaludo, ShowFinDeAnio, VueloNavidad } from "@/components/saludo-fiestas";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Inicio — Portal del Estudio Mansilla Garzón & Asoc." },
      {
        name: "description",
        content:
          "Novedades del estudio, accesos directos a los sistemas del día y padrones activos.",
      },
      { property: "og:title", content: "Inicio — Portal del Estudio Mansilla Garzón & Asoc." },
      {
        property: "og:description",
        content: "Novedades, accesos rápidos y padrones en un solo lugar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

const IMPORTANT = [
  { to: "/plantillas", label: "Acuerdo oficial de pago y medios permitidos" },
  { to: "/plantillas", label: "Protocolo de Constancias de Deuda" },
  { to: "/planes", label: "Tus planes de pago vencidos o por vencer" },
  { to: "/calendario", label: "Feriados, cumpleaños y vacaciones" },
] as const;

function greeting() {
  const h = new Date().getHours();
  if (h < 13) return "Buen día";
  if (h < 20) return "Buenas tardes";
  return "Buenas noches";
}

function Dashboard() {
  const { data: articles = [] } = useQuery(articlesQuery);
  const { data: bookmarks = [] } = useQuery(bookmarksQuery);
  const { data: profile } = useQuery(profileQuery);

  const tools = articles.filter((a) => a.is_tool && a.external_url).slice(0, 4);
  const savedArticles = bookmarks
    .map((b) => articles.find((a) => a.id === b.article_id))
    .filter((a): a is (typeof articles)[number] => Boolean(a))
    .slice(0, 3);

  const { data: staff = [] } = useQuery(staffDirectoryQuery);
  const { data: miEquipo } = useQuery(miEquipoQuery);
  const { data: ficha = null } = useQuery(fichaQuery);
  const birthdays = upcomingBirthdays(collectBirthdays(staff, ficha));
  const firstName = (profile?.full_name ?? "").trim().split(" ")[0];
  const fichaIncomplete =
    !ficha || !ficha.first_name || !ficha.whatsapp || !ficha.birth_day || !ficha.birth_month;

  return (
    <div className="space-y-8">
      <section className="relative">
        <p className="eyebrow first-letter:uppercase">
          {new Date().toLocaleDateString("es-AR", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </p>
        <h1 className="mt-1 text-5xl leading-tight">
          {greeting()}
          {firstName ? `, ${firstName}` : ""}
        </h1>
        <TuDia />
        <BotonSaludo />
        <VueloNavidad />
        <ShowFinDeAnio />
      </section>

      <SaludosRecibidos />

      <div className="grid gap-6 lg:grid-cols-[13fr_7fr]">
        <AnnouncementsBoard />
        <div className="space-y-6">
          <BirthdayPanel birthdays={birthdays} />
          <section className="surface p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">
              <CalendarDays className="size-5 text-primary" aria-hidden /> Agenda del equipo
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Feriados, cumpleaños y vacaciones programadas.
            </p>
            <Link
              to="/calendario"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Ver calendario <ArrowRight className="size-4" aria-hidden />
            </Link>
          </section>
          <ResenasInicio />
        </div>
      </div>

      {fichaIncomplete && (
        <Link
          to="/perfil"
          className="group flex items-center gap-4 rounded-xl border border-gold bg-gold/10 p-4 transition-colors hover:bg-gold/15"
        >
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <UserRound className="size-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-lg leading-snug">
              Primero: completá tu ficha personal
            </span>
            <span className="mt-0.5 block text-sm text-muted-foreground">
              Nombre, WhatsApp, cumpleaños y usuario de GM. Toma 1 minuto y tus datos ya quedan
              cargados para todo el equipo.
            </span>
          </span>
          <ArrowRight
            className="size-5 shrink-0 text-primary transition-transform group-hover:translate-x-1"
            aria-hidden
          />
        </Link>
      )}

      <ComoVamos compact defaultCartera={miEquipo?.cartera} />

      <Seccion
        id="equipo"
        titulo="Equipo y fotos"
        resumen="Reconocimientos y fotos del equipo."
        icono={<Users className="size-5" aria-hidden />}
      >
        <KudosWall />
        <Gallery limite={8} />
      </Seccion>


      <Seccion
        id="datos-utiles"
        titulo="Datos útiles y accesos"
        resumen="Lo importante, cuentas bancarias, líneas oficiales, sistemas e instancias de cartera."
        icono={<BookOpen className="size-5" aria-hidden />}
        abierta={false}
      >
        <section className="surface p-5">
          <h2 className="font-display text-xl">Lo importante que tenés que saber</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {IMPORTANT.map((i) => (
              <li key={i.label}>
                <Link
                  to={i.to}
                  className="group flex items-center justify-between gap-2 rounded-lg border border-border p-3 hover:border-primary/40"
                >
                  <span>{i.label}</span>
                  <ArrowRight
                    className="size-4 text-primary transition-transform group-hover:translate-x-1"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="surface p-5">
          <p className="text-[11px] font-semibold text-muted-foreground">
            Sistema de escritorio Windows
          </p>
          <p className="mt-1 text-sm">
            Gestión de Mora (GM) se abre en tu puesto al iniciar sesión en Windows: no tiene acceso
            web.
          </p>
          <Link
            to="/article/$slug"
            params={{ slug: "manual-gestion-de-mora" }}
            className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
          >
            Ver manual y criterios de carga <ArrowRight className="size-4" aria-hidden />
          </Link>
        </section>

        <BankAccounts />
        <OfficialLines />
        <section>
          <h2 className="flex items-center gap-2 font-display text-2xl">
            <TrendingUp className="size-5 text-primary" aria-hidden /> Instancias de cartera
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ventana de recupero de tres meses. Cada instancia tiene su criterio de negociación.
          </p>
          <div className="mt-4 grid gap-4 stagger-children md:grid-cols-3">
            {PADRONES.map((p) => (
              <Link key={p.code} to="/padrones" className="surface surface-lift block p-5">
                <span
                  className={cn(
                    "inline-flex size-9 items-center justify-center rounded-lg font-display text-sm font-bold",
                    p.className,
                  )}
                >
                  {p.code}
                </span>
                <p className="mt-3 text-sm font-semibold">{p.label}</p>
                <p className="mt-1 text-sm text-muted-foreground">{p.detail}</p>
              </Link>
            ))}
          </div>
        </section>

        <SystemsHub knownSlugs={new Set(articles.map((a) => a.slug))} />

        {tools.length > 0 && (
          <section>
            <h2 className="font-display text-2xl">Accesos directos a herramientas</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Abrí el sistema o consultá su guía paso a paso.
            </p>
            <ul className="mt-4 grid gap-3 stagger-children sm:grid-cols-2">
              {tools.map((tool) => (
                <li key={tool.id} className="surface surface-lift p-4">
                  <p className="font-semibold">{tool.title}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{tool.summary}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button asChild size="sm">
                      <a href={tool.external_url!} target="_blank" rel="noreferrer noopener">
                        {tool.external_label ?? "Abrir"}{" "}
                        <ExternalLink className="size-3.5" aria-hidden />
                      </a>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link to="/article/$slug" params={{ slug: tool.slug }}>
                        Ver guía
                      </Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {savedArticles.length > 0 && (
          <section>
            <div className="flex items-end justify-between gap-3">
              <h2 className="font-display text-2xl">Guardados recientes</h2>
              <Link to="/saved" className="text-sm underline hover:text-foreground">
                Ver todos
              </Link>
            </div>
            <ul className="mt-4 grid gap-3 stagger-children sm:grid-cols-3">
              {savedArticles.map((article) => (
                <li key={article.id} className="surface surface-lift p-4">
                  <Link
                    to="/article/$slug"
                    params={{ slug: article.slug }}
                    className="font-semibold hover:underline"
                  >
                    {article.title}
                  </Link>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {article.summary}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Seccion>
    </div>
  );
}
