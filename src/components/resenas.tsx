import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Copy, ExternalLink, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isoDate } from "@/lib/feriados";
import { canEdit, myRolesQuery } from "@/lib/roles";
import { staffDirectoryQuery } from "@/lib/staff";
import { cn } from "@/lib/utils";

// Reseñas que los clientes dejan en Google. Las cargan admin y senior (tabla resenas_google); las ve todo el equipo.

/** Ficha del estudio en Google Maps. */
const PLACE_ID = "ChIJYzhNOwCjMpQRKqmWPqiZIYM";
const VER_EN_GOOGLE = `https://search.google.com/local/reviews?placeid=${PLACE_ID}`;
const DEJAR_RESENA = `https://search.google.com/local/writereview?placeid=${PLACE_ID}`;

type Resena = {
  id: string;
  autor: string;
  estrellas: number;
  texto: string;
  fecha: string;
  mencion: string | null;
};

const resenasQuery = {
  queryKey: ["resenas_google"] as const,
  queryFn: async (): Promise<Resena[]> => {
    const { data, error } = await supabase
      .from("resenas_google")
      .select("id, autor, estrellas, texto, fecha, mencion")
      .order("fecha", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data ?? [];
  },
  staleTime: 5 * 60_000,
  retry: 1,
};

function Estrellas({ n }: { n: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${n} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn("size-4", i <= n ? "fill-gold text-gold" : "text-border")}
          aria-hidden
        />
      ))}
    </span>
  );
}

const fechaLarga = (f: string) =>
  new Date(f + "T12:00").toLocaleDateString("es-AR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

function Autor({ r }: { r: Resena }) {
  return (
    <p className="mt-3 text-sm">
      <span className="font-semibold">{r.autor}</span>
      <span className="text-muted-foreground">, {fechaLarga(r.fecha)}</span>
    </p>
  );
}

function Mencion({ nombre }: { nombre: string }) {
  return (
    <p className="mt-3 inline-block rounded-md bg-gold/15 px-2 py-1 text-xs font-medium text-gold-ink">
      Nombra a {nombre}
    </p>
  );
}

/** Tarjeta para Inicio: la última reseña buena (4 o 5 estrellas) con texto. */
export function ResenasInicio() {
  const { data = [] } = useQuery(resenasQuery);
  const r = data.find((x) => x.estrellas >= 4 && x.texto);
  return (
    <section className="surface p-5">
      <h2 className="text-lg">Lo que dicen en Google</h2>
      {r ? (
        <figure className="mt-3">
          <Estrellas n={r.estrellas} />
          <blockquote className="mt-2 line-clamp-5 whitespace-pre-line text-[0.95rem] leading-relaxed">
            {r.texto}
          </blockquote>
          <figcaption>
            <Autor r={r} />
            {r.mencion && <Mencion nombre={r.mencion} />}
          </figcaption>
        </figure>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">
          Acá va a aparecer la última reseña de un cliente.
        </p>
      )}
      <Link
        to="/resenas"
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
      >
        Ver las reseñas <ArrowRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}

/** Página completa de reseñas. */
export function Resenas() {
  const qc = useQueryClient();
  const { data = [], isLoading, isError } = useQuery(resenasQuery);
  const { data: roles = [] } = useQuery(myRolesQuery);
  const editor = canEdit(roles);
  // null = cerrado; "nueva" = alta; Resena = edición
  const [form, setForm] = useState<null | "nueva" | Resena>(null);
  const refrescar = () => qc.invalidateQueries({ queryKey: resenasQuery.queryKey });

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(DEJAR_RESENA);
      toast.success("Enlace copiado");
    } catch {
      toast.error("No se pudo copiar el enlace");
    }
  };

  const borrar = async (r: Resena) => {
    if (!confirm(`¿Borrar del portal la reseña de ${r.autor}? En Google no cambia nada.`)) return;
    const { error } = await supabase.from("resenas_google").delete().eq("id", r.id);
    if (error) toast.error("No se pudo borrar la reseña");
    else refrescar();
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl">
          <h1 className="text-4xl">Reseñas de Google</h1>
          <p className="mt-2 text-muted-foreground">
            Lo que los clientes cuentan de su experiencia con el estudio.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a href={VER_EN_GOOGLE} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden /> Ver todas en Google
            </a>
          </Button>
          <Button variant="outline" onClick={copiar}>
            <Copy aria-hidden /> Copiar enlace para pedir una reseña
          </Button>
          {editor && !isError && form === null && (
            <Button onClick={() => setForm("nueva")}>
              <Plus aria-hidden /> Cargar reseña
            </Button>
          )}
        </div>
      </header>

      {editor && form !== null && (
        <Formulario
          key={form === "nueva" ? "nueva" : form.id}
          item={form === "nueva" ? null : form}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            refrescar();
          }}
        />
      )}

      {isLoading && <p className="text-sm text-muted-foreground">Cargando reseñas…</p>}
      {isError && (
        <p className="surface p-5 text-sm">
          {editor
            ? "No se pudieron leer las reseñas. Si todavía no lo hiciste, corré «resenas-google.sql» en el SQL Editor de Supabase."
            : "No se pudieron leer las reseñas. Mientras tanto, podés verlas en Google."}
        </p>
      )}
      {!isLoading && !isError && data.length === 0 && (
        <p className="surface p-5 text-sm">
          {editor
            ? "Todavía no hay reseñas en el portal. Abrí las de Google, copiá una y tocá «Cargar reseña»."
            : "Todavía no hay reseñas en el portal. Podés verlas en Google."}
        </p>
      )}

      <ul className="gap-5 md:columns-2 xl:columns-3">
        {data.map((r) => (
          <li key={r.id} className="surface mb-5 break-inside-avoid p-5">
            <div className="flex items-start justify-between gap-3">
              <Estrellas n={r.estrellas} />
              {editor && (
                <span className="flex gap-1 text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => setForm(r)}
                    aria-label={`Editar la reseña de ${r.autor}`}
                    className="rounded p-1 hover:bg-secondary hover:text-foreground"
                  >
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => borrar(r)}
                    aria-label={`Borrar la reseña de ${r.autor}`}
                    className="rounded p-1 hover:bg-secondary hover:text-foreground"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </span>
              )}
            </div>
            {r.texto && (
              <blockquote className="mt-3 whitespace-pre-line leading-relaxed">
                {r.texto}
              </blockquote>
            )}
            <Autor r={r} />
            {r.mencion && <Mencion nombre={r.mencion} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Formulario({
  item,
  onClose,
  onSaved,
}: {
  item: Resena | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data: staff = [] } = useQuery(staffDirectoryQuery);
  const [autor, setAutor] = useState(item?.autor ?? "");
  const [estrellas, setEstrellas] = useState(item?.estrellas ?? 5);
  const [texto, setTexto] = useState(item?.texto ?? "");
  const [fecha, setFecha] = useState(item?.fecha ?? isoDate(new Date()));
  const [mencion, setMencion] = useState(item?.mencion ?? "");
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    const fila = {
      autor: autor.trim(),
      estrellas,
      texto: texto.trim(),
      fecha,
      mencion: mencion.trim() || null,
    };
    const { error } = item
      ? await supabase.from("resenas_google").update(fila).eq("id", item.id)
      : await supabase.from("resenas_google").insert(fila);
    setGuardando(false);
    if (error) {
      toast.error("No se pudo guardar la reseña");
      return;
    }
    toast.success("Reseña guardada");
    onSaved();
  };

  return (
    <form onSubmit={guardar} className="surface grid max-w-3xl gap-4 p-5 text-sm sm:grid-cols-2">
      <label className="space-y-1.5 font-medium">
        Nombre como figura en Google
        <Input required pattern=".*\S.*" value={autor} onChange={(e) => setAutor(e.target.value)} />
      </label>
      <label className="space-y-1.5 font-medium">
        Fecha de la reseña
        <Input
          type="date"
          required
          max={isoDate(new Date())}
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
        />
      </label>
      <fieldset>
        <legend className="mb-1.5 font-medium">Estrellas</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setEstrellas(n)}
              aria-label={`${n} de 5`}
              aria-pressed={estrellas === n}
              className="rounded p-1 hover:bg-secondary"
            >
              <Star
                className={cn("size-6", n <= estrellas ? "fill-gold text-gold" : "text-input")}
                aria-hidden
              />
            </button>
          ))}
        </div>
      </fieldset>
      <label className="space-y-1.5 font-medium">
        A quién nombra (opcional)
        <Input list="resenas-equipo" value={mencion} onChange={(e) => setMencion(e.target.value)} />
        <datalist id="resenas-equipo">
          {staff.map((s) => (
            <option key={s.id} value={s.full_name} />
          ))}
        </datalist>
      </label>
      <label className="space-y-1.5 font-medium sm:col-span-2">
        Texto de la reseña
        <Textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={guardando}>
          Guardar reseña
        </Button>
      </div>
    </form>
  );
}
