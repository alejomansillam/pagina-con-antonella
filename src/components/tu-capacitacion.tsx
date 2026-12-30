import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clock, PartyPopper } from "lucide-react";

import { articlesQuery, categoriesQuery, progressQuery, tintFor } from "@/lib/kb";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { BookmarkButton } from "@/components/bookmark-button";
import { OnboardingPath } from "@/components/onboarding-path";
import { cn } from "@/lib/utils";

/** Lecturas obligatorias, qué leer ahora y ruta de inducción. Vive en Capacitación (antes estaba en el Inicio). */
export function TuCapacitacion() {
  const { data: categories = [] } = useQuery(categoriesQuery);
  const { data: articles = [], isLoading } = useQuery(articlesQuery);
  const { data: progress = [] } = useQuery(progressQuery);

  const readIds = new Set(progress.map((p) => p.article_id));
  const required = articles.filter((a) => a.is_required);
  const done = required.filter((a) => readIds.has(a.id)).length;
  const pct = required.length ? Math.round((done / required.length) * 100) : 0;
  const complete = required.length > 0 && done === required.length;
  const next = required.filter((a) => !readIds.has(a.id)).slice(0, 3);

  return (
    <div className="space-y-6">
      <section className="surface p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-muted-foreground">Checklist de capacitación</p>
            <p className="font-display text-2xl">
              {done} de {required.length} completadas
            </p>
          </div>
          <span className="font-display text-3xl text-primary">{pct}%</span>
        </div>
        <Progress value={pct} className="mt-4" />

        {complete && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-n3 px-3 py-1.5 text-sm font-semibold text-n3-foreground">
            <PartyPopper className="size-4" aria-hidden />
            ¡Capacitación completa! Ya leíste todo lo obligatorio.
          </p>
        )}

        <ul className="mt-6 grid gap-3 stagger-children sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => {
            const items = required.filter((a) => a.category_id === category.id);
            const read = items.filter((a) => readIds.has(a.id)).length;
            const value = items.length ? Math.round((read / items.length) * 100) : 0;
            return (
              <li
                key={category.id}
                className="rounded-xl border border-border p-4 transition-colors hover:border-primary/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <Link
                    to="/category/$slug"
                    params={{ slug: category.slug }}
                    className="text-sm font-semibold hover:underline"
                  >
                    {category.name}
                  </Link>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[0.68rem] font-semibold",
                      tintFor(category.accent),
                    )}
                  >
                    {read}/{items.length}
                  </span>
                </div>
                <Progress value={value} className="mt-3 h-1.5" />
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="font-display text-2xl">Qué leer ahora</h2>
        {isLoading ? (
          <p className="mt-3 text-sm text-muted-foreground">Cargando tu ruta…</p>
        ) : next.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No queda lectura obligatoria pendiente. Podés explorar el material complementario en
            Manuales.
          </p>
        ) : (
          <ul className="mt-4 space-y-3 stagger-children">
            {next.map((article) => (
              <li
                key={article.id}
                className="surface surface-lift flex flex-wrap items-center gap-3 p-4"
              >
                <div className="min-w-0 flex-1">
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
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="size-3.5" aria-hidden />
                  {article.reading_minutes} min
                </span>
                <BookmarkButton articleId={article.id} />
                <Button asChild size="sm">
                  <Link to="/article/$slug" params={{ slug: article.slug }}>
                    Leer <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <OnboardingPath />
    </div>
  );
}
