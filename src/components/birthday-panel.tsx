import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Cake, Check, MessageCircle, PartyPopper, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { MONTHS, isToday, upcomingBirthdays, daysUntil, waLink, fichaQuery, normNombre, type Birthday } from "@/lib/staff";
import { celebrar } from "@/lib/celebrar";
import { enviarSaludo, misSaludosHoyQuery } from "@/lib/saludos";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function firstName(name: string) {
  return name.trim().split(" ")[0] || name;
}

export function BirthdayPanel({
  birthdays,
  className,
  limit = 6,
}: {
  birthdays: Birthday[];
  className?: string;
  limit?: number;
}) {
  const today = birthdays.filter((b) => isToday(b));
  const next = upcomingBirthdays(birthdays)
    .filter((b) => !isToday(b))
    .slice(0, limit);

  const { data: ficha = null } = useQuery(fichaQuery);
  const { data: enviados = [] } = useQuery(misSaludosHoyQuery);
  const esYo = (b: Birthday) => !!ficha && (b.id === ficha.id || (!!ficha.full_name && normNombre(b.name) === normNombre(ficha.full_name)));

  return (
    <section className={cn("rounded-xl border border-border bg-card p-5", className)}>
      <h2 className="flex items-center gap-2 font-display text-lg font-bold">
        <Cake className="size-5 text-primary" aria-hidden />
        Cumpleaños del equipo
      </h2>

      {today.length > 0 && (
        <div className="mt-4 space-y-3">
          {today.map((b) => {
            const nombre = firstName(b.name);
            return (
              <div
                key={b.id}
                className="relative overflow-hidden rounded-xl border-2 border-[#D4AF37]/70 bg-gradient-to-br from-[#D4AF37]/15 via-card to-primary/10 p-4 shadow-[0_0_0_1px_rgba(212,175,55,0.25),0_10px_30px_-12px_rgba(212,175,55,0.45)]"
              >
                <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  <Sparkles className="size-3.5" aria-hidden /> Hoy festejamos
                </p>
                <p className="mt-2 flex items-center gap-2 font-display text-xl font-bold">
                  <span aria-hidden className="text-2xl">
                    🎂
                  </span>
                  ¡Hoy celebramos a {nombre}!
                </p>
                {b.role ? <p className="mt-0.5 text-sm text-muted-foreground">{b.role}</p> : null}

                {esYo(b) ? (
                  <p className="mt-3 text-sm">¡Feliz cumpleaños! 🎉 Tus saludos aparecen arriba, en tu Inicio.</p>
                ) : (
                  <SaludoForm b={b} nombre={nombre} yaEnviado={enviados.some((s) => s.destinatario_id === b.id)} />
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {b.whatsapp ? (
                    <Button size="sm" variant="outline" asChild>
                      <a
                        href={`${waLink(b.whatsapp)}?text=${encodeURIComponent(
                          `¡Feliz cumpleaños ${nombre}! 🎉 Que tengas un excelente día de parte de todo el equipo de Mansilla Garzón & Asoc.`,
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MessageCircle className="size-4" aria-hidden /> Enviar saludo por WhatsApp
                      </a>
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {next.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {next.map((b) => {
            const d = daysUntil(b);
            return (
              <li
                key={b.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-paper px-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate font-medium">{b.name}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {b.day} de {MONTHS[b.month - 1]}
                  </span>
                  <span
                    className={cn(
                      "rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.1em]",
                      d <= 7 ? "bg-primary/10 text-primary" : "text-muted-foreground",
                    )}
                  >
                    {d === 1 ? "mañana" : `en ${d} días`}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        today.length === 0 && (
          <p className="mt-4 text-sm text-muted-foreground">
            Todavía no hay cumpleaños cargados. Completá tu fecha en Mi ficha para aparecer acá.
          </p>
        )
      )}
    </section>
  );
}

function SaludoForm({ b, nombre, yaEnviado }: { b: Birthday; nombre: string; yaEnviado: boolean }) {
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [msg, setMsg] = useState(`¡Feliz cumpleaños ${nombre}! 🎉 Que tengas un día hermoso.`);
  const [busy, setBusy] = useState(false);

  const enviar = async () => {
    if (!msg.trim()) { toast.error("Escribí tu saludo"); return; }
    setBusy(true);
    try {
      await enviarSaludo({ id: b.id, nombre: b.name }, msg);
      celebrar();
      toast.success(`¡Le llegó tu saludo a ${nombre}! 🎂`);
      setAbierto(false);
      qc.invalidateQueries({ queryKey: ["cumple_saludos"] });
    } catch {
      toast.error("No se pudo enviar el saludo");
    } finally {
      setBusy(false);
    }
  };

  if (!abierto) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => setAbierto(true)}>
          <PartyPopper className="size-4" aria-hidden /> {yaEnviado ? "Dejar otro saludo" : `¡Saludar a ${nombre}! 🥳`}
        </Button>
        {yaEnviado && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <Check className="size-3.5" aria-hidden /> Ya le dejaste tu saludo
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="mt-4 space-y-2">
      <textarea
        rows={3}
        maxLength={600}
        value={msg}
        onChange={(e) => setMsg(e.target.value)}
        aria-label={`Saludo para ${nombre}`}
        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
      />
      <div className="flex gap-2">
        <Button size="sm" onClick={enviar} disabled={busy}>
          <Send className="size-4" aria-hidden /> Enviar saludo
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setAbierto(false)}>Cancelar</Button>
      </div>
    </div>
  );
}
