import { useEffect, useId, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  List,
  Mail,
  Pencil,
  Plus,
  Send,
  Server,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { canEdit, myRolesQuery } from "@/lib/roles";
import { HOLIDAYS } from "@/lib/feriados";
import {
  CANALES,
  CARTERAS_ENVIO,
  MESES_CORTOS,
  TRAMOS,
  VENTANAS,
  agregarEnvios,
  borrarEnvio,
  canalCortoPortal,
  editarEnvio,
  enviosQuery,
  estiloCartera,
  sugerenciasEnviosQuery,
  type EnvioNuevo,
  type EnvioPortal,
} from "@/lib/envios";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/envios")({
  head: () => ({
    meta: [
      { title: "Cronograma de envíos — Portal del Estudio Mansilla Garzón & Asoc." },
      { name: "description", content: "Envíos programados por cartera: WhatsApp, mail, API y Outlook." },
    ],
  }),
  component: CronogramaEnvios,
});

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoyCba = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(new Date());
const deIso = (s: string) => new Date(s + "T12:00:00");
const mayus = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const fechaLarga = (s: string) =>
  mayus(deIso(s).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" }));
const miles = (n: number | null) => (n == null ? "" : n.toLocaleString("es-AR"));

/** Semanas (lunes a viernes) que cubren el mes. */
function semanasDelMes(anio: number, mes: number) {
  const primero = new Date(anio, mes, 1, 12);
  const lunes = new Date(primero);
  lunes.setDate(primero.getDate() - ((primero.getDay() + 6) % 7));
  const semanas: string[][] = [];
  const ultimo = new Date(anio, mes + 1, 0, 12);
  const cursor = new Date(lunes);
  while (cursor <= ultimo) {
    const semana: string[] = [];
    for (let i = 0; i < 5; i++) {
      const d = new Date(cursor);
      d.setDate(cursor.getDate() + i);
      semana.push(iso(d));
    }
    semanas.push(semana);
    cursor.setDate(cursor.getDate() + 7);
  }
  return semanas;
}

/** Próximos días hábiles después de una fecha (para repetir un envío). */
function proximosHabiles(desde: string, n: number) {
  const out: string[] = [];
  const d = deIso(desde);
  while (out.length < n) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6 && !HOLIDAYS[iso(d)]) out.push(iso(d));
  }
  return out;
}

const IconoCanal = ({ canal, className }: { canal: string | null; className?: string }) => {
  const I = canal === "mail" || canal === "outlook" ? Mail : canal === "api" ? Server : Send;
  return <I className={className} aria-hidden />;
};

function CronogramaEnvios() {
  const qc = useQueryClient();
  const hoy = hoyCba();
  const [mesSel, setMesSel] = useState(() => ({ anio: +hoy.slice(0, 4), mes: +hoy.slice(5, 7) - 1 }));
  const [vista, setVista] = useState<"mes" | "lista">("mes");
  const [filtro, setFiltro] = useState<string>("todas-las-carteras");
  const { data: roles = [], isLoading: cargandoRoles } = useQuery(myRolesQuery);
  const editor = canEdit(roles);

  const semanas = useMemo(() => semanasDelMes(mesSel.anio, mesSel.mes), [mesSel]);
  const desde = semanas[0]![0]!;
  const hasta = semanas[semanas.length - 1]![4]!;
  const { data: envios = [], isError, isLoading } = useQuery(enviosQuery(desde, hasta));

  // Si otro senior agrega o cambia un envío, se actualiza solo.
  const canal = useId();
  useEffect(() => {
    const ch = supabase
      .channel(`envios-${canal}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "envios_cronograma" }, () =>
        qc.invalidateQueries({ queryKey: ["envios_cronograma"] }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [canal, qc]);

  const visibles = envios.filter(
    (e) => filtro === "todas-las-carteras" || e.sin_envio || e.cartera === filtro || e.cartera === "todas",
  );
  const porDia = useMemo(() => {
    const m = new Map<string, EnvioPortal[]>();
    for (const e of visibles) m.set(e.fecha, [...(m.get(e.fecha) ?? []), e]);
    return m;
  }, [visibles]);

  // Formulario: null = cerrado; { fecha } = alta; { envio } = edición; { copia } = duplicar
  const [form, setForm] = useState<null | { fecha: string } | { envio: EnvioPortal } | { copia: EnvioPortal }>(null);
  const [detalle, setDetalle] = useState<EnvioPortal | null>(null);

  const mover = (delta: number) =>
    setMesSel(({ anio, mes }) => {
      const d = new Date(anio, mes + delta, 1);
      return { anio: d.getFullYear(), mes: d.getMonth() };
    });
  const tituloMes = mayus(new Date(mesSel.anio, mesSel.mes, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" }));
  const delMes = visibles.filter((e) => +e.fecha.slice(5, 7) - 1 === mesSel.mes && !e.sin_envio);

  // Solo administradores y seniors.
  if (cargandoRoles) return <p className="text-sm text-muted-foreground">Cargando…</p>;
  if (!editor)
    return <p className="text-muted-foreground">El cronograma de envíos lo ven solo los administradores y seniors.</p>;

  return (
    <div className="space-y-6">
      <header className="ink-panel relative overflow-hidden p-7 md:p-9">
        <p className="eyebrow">Herramientas · Cronograma</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 font-display text-3xl md:text-4xl">
              <CalendarDays className="size-8 text-gold" aria-hidden /> Cronograma de envíos
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-ink-foreground/75">
              Qué sale cada día, de qué cartera y por qué canal.
              {editor ? " Agregá un envío con el botón o tocando el + de cualquier día." : ""}
            </p>
          </div>
          {editor && (
            <Button onClick={() => setForm({ fecha: hoy })} className="bg-gold text-ink hover:bg-gold-soft">
              <Plus className="size-4" /> Agregar envío
            </Button>
          )}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
          {CARTERAS_ENVIO.map((c) => (
            <span key={c.v} className="inline-flex items-center gap-1.5 rounded-full bg-ink-foreground/[0.08] px-2.5 py-1">
              <span className={cn("size-2 rounded-full", c.punto)} /> {c.v === "todas" ? "Todas las carteras" : c.l}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-foreground/[0.08] px-2.5 py-1">
            <span className="size-2 rounded-full bg-red-500" /> Feriado
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-foreground/[0.08] px-2.5 py-1">
            <span className="size-2 rounded-full bg-zinc-400" /> Sin envío Meta
          </span>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button size="icon" variant="outline" onClick={() => mover(-1)} aria-label="Mes anterior">
            <ChevronLeft className="size-4" />
          </Button>
          <p className="min-w-44 text-center font-display text-2xl">{tituloMes}</p>
          <Button size="icon" variant="outline" onClick={() => mover(1)} aria-label="Mes siguiente">
            <ChevronRight className="size-4" />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMesSel({ anio: +hoy.slice(0, 4), mes: +hoy.slice(5, 7) - 1 })}>
            Hoy
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-border p-0.5 text-sm">
            {[{ v: "todas-las-carteras", l: "Todas" }, ...CARTERAS_ENVIO.filter((c) => c.v !== "todas")].map((c) => (
              <button
                key={c.v}
                onClick={() => setFiltro(c.v)}
                className={cn("rounded-full px-3 py-1", filtro === c.v ? "bg-primary text-primary-foreground" : "hover:bg-secondary")}
              >
                {c.l}
              </button>
            ))}
          </div>
          <div className="flex rounded-full border border-border p-0.5 text-sm">
            <button
              onClick={() => setVista("mes")}
              className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1", vista === "mes" ? "bg-secondary font-medium" : "")}
            >
              <CalendarDays className="size-3.5" /> Mes
            </button>
            <button
              onClick={() => setVista("lista")}
              className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1", vista === "lista" ? "bg-secondary font-medium" : "")}
            >
              <List className="size-3.5" /> Lista
            </button>
          </div>
        </div>
      </div>

      {isError && (
        <p className="surface p-4 text-sm text-muted-foreground">
          No se pudo leer el cronograma. Si es la primera vez, falta correr el SQL «cronograma-envios.sql» en Supabase.
        </p>
      )}

      {vista === "mes" ? (
        <div className="surface overflow-hidden">
          <div className="grid grid-cols-5 border-b border-border bg-secondary/60 text-xs font-semibold text-muted-foreground">
            {DIAS.map((d) => (
              <div key={d} className="px-3 py-2">
                {d}
              </div>
            ))}
          </div>
          {semanas.map((semana) => (
            <div key={semana[0]} className="grid grid-cols-5 border-b border-border last:border-b-0">
              {semana.map((dia) => {
                const otroMes = +dia.slice(5, 7) - 1 !== mesSel.mes;
                const feriado = HOLIDAYS[dia];
                const items = porDia.get(dia) ?? [];
                const esHoy = dia === hoy;
                return (
                  <div
                    key={dia}
                    className={cn(
                      "group relative min-h-32 border-r border-border p-2 last:border-r-0",
                      otroMes && "bg-secondary/40",
                      feriado && "bg-red-500/[0.06]",
                      esHoy && "ring-2 ring-inset ring-gold",
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span
                        className={cn(
                          "text-sm font-semibold",
                          otroMes && "text-muted-foreground/60",
                          esHoy && "rounded-full bg-gold px-2 text-ink",
                        )}
                      >
                        {+dia.slice(8, 10)}
                        {esHoy && " · hoy"}
                      </span>
                      {editor && !feriado && (
                        <button
                          onClick={() => setForm({ fecha: dia })}
                          aria-label={`Agregar envío el ${fechaLarga(dia)}`}
                          className="flex size-6 items-center justify-center rounded-full text-muted-foreground opacity-0 transition hover:bg-primary hover:text-primary-foreground group-hover:opacity-100"
                        >
                          <Plus className="size-4" />
                        </button>
                      )}
                    </div>
                    {feriado && (
                      <p className="mb-1 rounded-md bg-red-500/15 px-2 py-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                        Feriado · {feriado}
                      </p>
                    )}
                    <ul className="space-y-1">
                      {items.map((e) => (
                        <li key={e.id}>
                          <ChipEnvio envio={e} onClick={() => setDetalle(e)} />
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <ListaMes envios={delMes} editor={editor} onAbrir={setDetalle} cargando={isLoading} />
      )}

      <DetalleEnvio
        envio={detalle}
        editor={editor}
        onClose={() => setDetalle(null)}
        onEditar={(e) => {
          setDetalle(null);
          setForm({ envio: e });
        }}
        onDuplicar={(e) => {
          setDetalle(null);
          setForm({ copia: e });
        }}
        onBorrado={() => {
          setDetalle(null);
          void qc.invalidateQueries({ queryKey: ["envios_cronograma"] });
        }}
      />

      {editor && (
        <FormularioEnvio
          abierto={form !== null}
          inicial={form}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            void qc.invalidateQueries({ queryKey: ["envios_cronograma"] });
          }}
        />
      )}
    </div>
  );
}

function ChipEnvio({ envio: e, onClick }: { envio: EnvioPortal; onClick: () => void }) {
  if (e.sin_envio) {
    return (
      <button
        onClick={onClick}
        className="flex w-full items-center gap-1.5 rounded-md border border-dashed border-zinc-400/70 bg-zinc-500/10 px-2 py-1 text-left text-[11px] text-muted-foreground"
      >
        <Ban className="size-3 shrink-0" aria-hidden /> <span className="line-clamp-2">{e.accion}</span>
      </button>
    );
  }
  const est = estiloCartera(e.cartera);
  return (
    <button
      onClick={onClick}
      title={[e.plantilla && `Plantilla: ${e.plantilla}`, e.franja && `Franja: ${e.franja}`, e.nota].filter(Boolean).join(" · ")}
      className={cn(
        "flex w-full items-start gap-1.5 rounded-md border px-2 py-1 text-left text-[11px] leading-snug transition hover:shadow-sm",
        est?.color ?? "border-border bg-secondary",
      )}
    >
      <IconoCanal canal={e.canal} className="mt-0.5 size-3 shrink-0" />
      <span className="min-w-0">
        <span className="font-semibold">
          {e.cartera === "todas" ? "Todas" : e.cartera}
          {e.tramo && ` ${e.tramo}`}
        </span>{" "}
        · {e.accion}
        {e.volumen != null && <span className="opacity-70"> · {miles(e.volumen)}</span>}
      </span>
    </button>
  );
}

function ListaMes({
  envios,
  onAbrir,
  cargando,
}: {
  envios: EnvioPortal[];
  editor: boolean;
  onAbrir: (e: EnvioPortal) => void;
  cargando: boolean;
}) {
  if (cargando) return <p className="text-sm text-muted-foreground">Cargando…</p>;
  if (envios.length === 0) return <p className="surface p-4 text-sm text-muted-foreground">No hay envíos cargados este mes.</p>;
  return (
    <div className="surface overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-secondary/60 text-left text-xs text-muted-foreground">
          <tr>
            {["Día", "Cartera", "Tramo", "Acción", "Canal", "Plantilla", "Franja", "Volumen"].map((h) => (
              <th key={h} className="px-3 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {envios.map((e) => {
            const est = estiloCartera(e.cartera);
            return (
              <tr key={e.id} onClick={() => onAbrir(e)} className="cursor-pointer border-t border-border hover:bg-secondary/40">
                <td className="whitespace-nowrap px-3 py-2 capitalize">
                  {deIso(e.fecha).toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" })}
                </td>
                <td className="px-3 py-2">
                  <span className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold", est?.color)}>
                    {e.cartera === "todas" ? "Todas" : e.cartera}
                  </span>
                </td>
                <td className="px-3 py-2">{e.tramo}</td>
                <td className="px-3 py-2 font-medium">{e.accion}</td>
                <td className="px-3 py-2">{canalCortoPortal(e.canal)}</td>
                <td className="px-3 py-2 text-muted-foreground">{e.plantilla}</td>
                <td className="px-3 py-2 text-muted-foreground">{e.franja}</td>
                <td className="px-3 py-2 text-right tabular-nums">{miles(e.volumen)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DetalleEnvio({
  envio: e,
  editor,
  onClose,
  onEditar,
  onDuplicar,
  onBorrado,
}: {
  envio: EnvioPortal | null;
  editor: boolean;
  onClose: () => void;
  onEditar: (e: EnvioPortal) => void;
  onDuplicar: (e: EnvioPortal) => void;
  onBorrado: () => void;
}) {
  const borrar = async () => {
    if (!e || !confirm(`¿Borrar «${e.accion}» del ${fechaLarga(e.fecha)}?`)) return;
    try {
      await borrarEnvio(e.id);
      toast.success("Envío borrado");
      onBorrado();
    } catch {
      toast.error("No se pudo borrar");
    }
  };
  const est = estiloCartera(e?.cartera ?? null);
  const filas: [string, string | null | undefined][] = e
    ? [
        ["Padrón", e.padron],
        ["Canal", e.sin_envio ? null : CANALES.find((c) => c.v === e.canal)?.l],
        ["Plantilla", e.plantilla],
        ["Franja", e.franja],
        ["Volumen", e.volumen != null ? miles(e.volumen) : null],
        ["Ventana de cobro", e.ventana],
        ["Nota", e.nota],
        ["Cargado por", e.autor],
      ]
    : [];
  return (
    <Dialog open={e !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        {e && (
          <>
            <DialogHeader>
              <DialogDescription>{fechaLarga(e.fecha)}</DialogDescription>
              <DialogTitle className="flex flex-wrap items-center gap-2 font-display text-xl">
                {!e.sin_envio && (
                  <span className={cn("rounded-full border px-2 py-0.5 text-sm", est?.color)}>
                    {e.cartera === "todas" ? "Todas" : e.cartera}
                    {e.tramo && ` ${e.tramo}`}
                  </span>
                )}
                {e.accion}
              </DialogTitle>
            </DialogHeader>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              {filas
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
            {editor && (
              <div className="mt-2 flex flex-wrap justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => void borrar()}>
                  <Trash2 className="size-4" /> Borrar
                </Button>
                <Button size="sm" variant="outline" onClick={() => onDuplicar(e)}>
                  <Copy className="size-4" /> Duplicar a otro día
                </Button>
                <Button size="sm" onClick={() => onEditar(e)}>
                  <Pencil className="size-4" /> Editar
                </Button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

type Inicial = null | { fecha: string } | { envio: EnvioPortal } | { copia: EnvioPortal };

const VACIO: EnvioNuevo = {
  fecha: "",
  ventana: null,
  cartera: "1135",
  padron: null,
  tramo: "N1",
  accion: "",
  canal: "whatsapp",
  plantilla: null,
  franja: null,
  volumen: null,
  nota: null,
  sin_envio: false,
};

function FormularioEnvio({
  abierto,
  inicial,
  onClose,
  onSaved,
}: {
  abierto: boolean;
  inicial: Inicial;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data: sug } = useQuery(sugerenciasEnviosQuery);
  const editando = inicial && "envio" in inicial ? inicial.envio : null;
  const [f, setF] = useState<EnvioNuevo>(VACIO);
  const [extras, setExtras] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const ids = useId();

  useEffect(() => {
    if (!inicial) return;
    if ("envio" in inicial) setF({ ...inicial.envio });
    else if ("copia" in inicial) setF({ ...inicial.copia, fecha: proximosHabiles(inicial.copia.fecha, 1)[0]! });
    else {
      const mes = MESES_CORTOS[+inicial.fecha.slice(5, 7) - 1]!;
      setF({ ...VACIO, fecha: inicial.fecha, padron: mes });
    }
    setExtras([]);
  }, [inicial]);

  const set = <K extends keyof EnvioNuevo>(k: K, v: EnvioNuevo[K]) => setF((p) => ({ ...p, [k]: v }));
  const siguientes = f.fecha ? proximosHabiles(f.fecha, 5) : [];
  const chip = (activo: boolean) =>
    cn(
      "rounded-full border px-3 py-1 text-sm transition-colors",
      activo ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary",
    );
  const lbl = "flex flex-col gap-1.5 text-xs font-medium text-muted-foreground";

  const guardar = async () => {
    if (!f.fecha) {
      toast.error("Elegí el día");
      return;
    }
    if (!f.accion.trim()) {
      toast.error(f.sin_envio ? "Escribí el motivo" : "Escribí qué se envía");
      return;
    }
    const limpio: EnvioNuevo = {
      ...f,
      accion: f.accion.trim(),
      cartera: f.sin_envio ? null : f.cartera,
      tramo: f.sin_envio ? null : f.tramo,
      canal: f.sin_envio ? null : f.canal,
      padron: f.sin_envio ? null : f.padron?.trim() || null,
      plantilla: f.sin_envio ? null : f.plantilla?.trim() || null,
      franja: f.sin_envio ? null : f.franja?.trim() || null,
      volumen: f.sin_envio ? null : f.volumen,
      nota: f.nota?.trim() || null,
      ventana: f.ventana || null,
    };
    setBusy(true);
    try {
      if (editando) {
        await editarEnvio(editando.id, limpio);
        toast.success("Cambios guardados");
      } else {
        const fechas = [f.fecha, ...extras.filter((d) => d !== f.fecha)];
        await agregarEnvios(limpio, fechas);
        toast.success(fechas.length > 1 ? `Envío agregado en ${fechas.length} días` : "Envío agregado");
      }
      onSaved();
    } catch {
      toast.error("No se pudo guardar");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {editando ? "Editar envío" : inicial && "copia" in inicial ? "Duplicar envío" : "Agregar envío"}
          </DialogTitle>
          <DialogDescription>Completá lo que corresponda; lo opcional se puede dejar vacío.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex rounded-full border border-border p-0.5 text-sm">
            <button className={cn("flex-1 rounded-full px-3 py-1.5", !f.sin_envio && "bg-secondary font-semibold")} onClick={() => set("sin_envio", false)}>
              <Send className="mr-1 inline size-3.5" /> Envío
            </button>
            <button className={cn("flex-1 rounded-full px-3 py-1.5", f.sin_envio && "bg-secondary font-semibold")} onClick={() => set("sin_envio", true)}>
              <Ban className="mr-1 inline size-3.5" /> Día sin envío Meta
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={lbl}>
              Día *
              <Input type="date" value={f.fecha} onChange={(e) => set("fecha", e.target.value)} />
              {f.fecha && <span className="font-normal">{fechaLarga(f.fecha)}{HOLIDAYS[f.fecha] ? ` · ⚠️ Feriado: ${HOLIDAYS[f.fecha]}` : ""}</span>}
            </label>
            <div className={lbl}>
              Ventana de cobro
              <div className="flex flex-wrap gap-1.5">
                {VENTANAS.map((v) => (
                  <button key={v} type="button" className={chip(f.ventana === v)} onClick={() => set("ventana", f.ventana === v ? null : v)}>
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {!editando && siguientes.length > 0 && (
            <div className={lbl}>
              ¿Se repite? Marcá otros días hábiles con el mismo envío
              <div className="flex flex-wrap gap-1.5">
                {siguientes.map((d) => {
                  const on = extras.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      className={chip(on)}
                      onClick={() => setExtras((xs) => (on ? xs.filter((x) => x !== d) : [...xs, d]))}
                    >
                      {deIso(d).toLocaleDateString("es-AR", { weekday: "short", day: "numeric" })}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!f.sin_envio && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className={lbl}>
                  Cartera *
                  <div className="flex flex-wrap gap-1.5">
                    {CARTERAS_ENVIO.map((c) => (
                      <button key={c.v} type="button" className={chip(f.cartera === c.v)} onClick={() => set("cartera", c.v)}>
                        <span className={cn("mr-1.5 inline-block size-2 rounded-full", c.punto)} />
                        {c.l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={lbl}>
                  Tramo
                  <div className="flex flex-wrap gap-1.5">
                    {TRAMOS.map((t) => (
                      <button key={t} type="button" className={chip(f.tramo === t)} onClick={() => set("tramo", f.tramo === t ? null : t)}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className={lbl}>
                Canal *
                <div className="flex flex-wrap gap-1.5">
                  {CANALES.map((c) => (
                    <button key={c.v} type="button" className={chip(f.canal === c.v)} onClick={() => set("canal", c.v)}>
                      <IconoCanal canal={c.v} className="mr-1 inline size-3.5" />
                      {c.l}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <label className={lbl}>
            {f.sin_envio ? "Motivo *" : "Qué se envía *"}
            <Input
              list={`${ids}-acciones`}
              value={f.accion}
              maxLength={200}
              placeholder={f.sin_envio ? "Ej.: Sin envío Meta: atender remanente" : "Ej.: V1 pase a estudio"}
              onChange={(e) => set("accion", e.target.value)}
            />
            <datalist id={`${ids}-acciones`}>
              {sug?.acciones.map((a) => <option key={a} value={a} />)}
            </datalist>
          </label>

          {!f.sin_envio && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={lbl}>
                Plantilla
                <Input list={`${ids}-plantillas`} value={f.plantilla ?? ""} placeholder="Ej.: P1 Pase a estudio" onChange={(e) => set("plantilla", e.target.value)} />
                <datalist id={`${ids}-plantillas`}>
                  {sug?.plantillas.map((a) => <option key={a} value={a} />)}
                </datalist>
              </label>
              <label className={lbl}>
                Franja horaria
                <Input list={`${ids}-franjas`} value={f.franja ?? ""} placeholder="Ej.: 08:00–10:00 en tandas" onChange={(e) => set("franja", e.target.value)} />
                <datalist id={`${ids}-franjas`}>
                  {sug?.franjas.map((a) => <option key={a} value={a} />)}
                </datalist>
              </label>
              <label className={lbl}>
                Padrón (mes)
                <select
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
                  value={f.padron ?? ""}
                  onChange={(e) => set("padron", e.target.value || null)}
                >
                  <option value="">—</option>
                  {MESES_CORTOS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className={lbl}>
                Volumen
                <Input
                  type="number"
                  min={0}
                  step={50}
                  value={f.volumen ?? ""}
                  placeholder="Ej.: 1500"
                  onChange={(e) => set("volumen", e.target.value === "" ? null : Math.max(0, Math.round(+e.target.value)))}
                />
              </label>
            </div>
          )}

          <label className={lbl}>
            Nota (opcional)
            <Input value={f.nota ?? ""} maxLength={500} placeholder="Ej.: Ratios 5-6-7-8 · Viernes: decanta sábado" onChange={(e) => set("nota", e.target.value)} />
          </label>
        </div>

        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => void guardar()} disabled={busy}>
            {editando ? "Guardar cambios" : extras.length ? `Agregar en ${extras.length + 1} días` : "Agregar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
