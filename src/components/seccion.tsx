import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

const leer = (k: string): boolean | null => {
  try {
    const v = localStorage.getItem(`mg-seccion-${k}`);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
};
const guardar = (k: string, v: boolean) => {
  try {
    localStorage.setItem(`mg-seccion-${k}`, v ? "1" : "0");
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
};

/**
 * Bloque colapsable del Inicio. Recuerda en esta PC si cada uno lo dejó abierto o cerrado.
 * El contenido cerrado no se monta, así no carga datos ni fotos que nadie está mirando.
 */
export function Seccion({
  id,
  titulo,
  resumen,
  icono,
  abierta = true,
  children,
  className,
}: {
  id: string;
  titulo: string;
  resumen?: ReactNode;
  icono?: ReactNode;
  abierta?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(abierta);
  useEffect(() => {
    const v = leer(id);
    if (v !== null) setOpen(v);
  }, [id]);
  const toggle = () => {
    setOpen((o) => {
      guardar(id, !o);
      return !o;
    });
  };

  return (
    <section className={cn("rounded-2xl border border-border bg-card/40", className)}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-2xl px-5 py-4 text-left transition-colors hover:bg-secondary/60"
      >
        {icono && <span className="text-primary">{icono}</span>}
        <span className="min-w-0 flex-1">
          <span className="block font-display text-xl leading-tight">{titulo}</span>
          {resumen && <span className="mt-0.5 block text-sm text-muted-foreground">{resumen}</span>}
        </span>
        <span className="hidden text-xs font-medium text-muted-foreground sm:inline">{open ? "Ocultar" : "Mostrar"}</span>
        <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && <div className="space-y-6 px-5 pb-5">{children}</div>}
    </section>
  );
}
