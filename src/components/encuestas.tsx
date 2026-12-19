import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardCopy, Lock, LockOpen, Plus, Trash2, Users, Vote, X } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { canEdit, myRolesQuery } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Encuestas simples dentro de Novedades: admin/senior las crean, cada integrante responde una vez
// (puede cambiar mientras esté abierta) y admin/senior ven la lista de quién respondió qué.

type Encuesta = {
  id: string;
  pregunta: string;
  detalle: string | null;
  opciones: string[];
  multiple: boolean;
  cierra: string | null;
  cerrada: boolean;
  autor: string | null;
  created_at: string;
};
type Respuesta = { encuesta_id: string; user_id: string; nombre: string | null; opciones: number[]; comentario: string | null; updated_at: string };

const hoyCba = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(new Date());
const fechaCorta = (k: string) => new Date(k + "T12:00").toLocaleDateString("es-AR", { day: "numeric", month: "short" });
const abierta = (e: Encuesta) => !e.cerrada && (!e.cierra || e.cierra >= hoyCba());

const encQuery = {
  queryKey: ["encuestas"] as const,
  queryFn: async () => {
    const [enc, resp, cnt, me] = await Promise.all([
      supabase.from("encuestas").select("*").order("created_at", { ascending: false }).limit(20),
      supabase.from("encuesta_respuestas").select("*").order("updated_at"),
      supabase.rpc("encuestas_conteo"),
      supabase.auth.getUser(),
    ]);
    if (enc.error) throw enc.error;
    const conteo: Record<string, number> = {};
    for (const c of (cnt.data ?? []) as { encuesta_id: string; respuestas: number }[]) conteo[c.encuesta_id] = Number(c.respuestas);
    return {
      encuestas: (enc.data ?? []) as Encuesta[],
      respuestas: (resp.data ?? []) as Respuesta[],
      conteo,
      uid: me.data.user?.id ?? null,
    };
  },
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
};

async function miNombre() {
  const { data: u } = await supabase.auth.getUser();
  const uid = u.user?.id;
  if (!uid) return null;
  const { data: p } = await supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle();
  return p?.full_name ?? u.user?.email ?? null;
}

/** verPasadas: admin/senior ven también las cerradas o vencidas (con «Mostrar pasados» en Novedades). */
export function Encuestas({ verPasadas = false }: { verPasadas?: boolean }) {
  const qc = useQueryClient();
  const { data } = useQuery(encQuery);
  const { data: roles = [] } = useQuery(myRolesQuery);
  const editor = canEdit(roles);
  const [creando, setCreando] = useState(false);
  const refrescar = () => qc.invalidateQueries({ queryKey: ["encuestas"] });

  const todas = data?.encuestas ?? [];
  // Por defecto se ven solo las abiertas. Las cerradas quedan guardadas: admin/senior las ven con «Mostrar pasados».
  const visibles = editor && verPasadas ? todas : todas.filter(abierta);
  const cerradas = todas.length - todas.filter(abierta).length;
  if (!editor && visibles.length === 0) return null;

  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-border bg-gradient-to-br from-gold/[0.08] via-card to-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Encuestas</p>
          <p className="font-display text-lg leading-tight">Tu opinión cuenta</p>
        </div>
        {editor && !creando && (
          <Button size="sm" variant="outline" onClick={() => setCreando(true)}>
            <Plus className="size-4" /> Nueva encuesta
          </Button>
        )}
      </div>
      <div className="space-y-3 p-4">
        {editor && creando && <NuevaEncuesta onClose={() => setCreando(false)} onSaved={() => { setCreando(false); refrescar(); }} />}
        {visibles.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No hay encuestas abiertas{editor && cerradas > 0 && !verPasadas ? ` (${cerradas} cerrada${cerradas === 1 ? "" : "s"}: tocá «Mostrar pasados»)` : ""}. Creá una para saber, por ejemplo, quién asiste a un evento.
          </p>
        )}
        {visibles.map((e) => (
          <Tarjeta
            key={e.id}
            e={e}
            editor={editor}
            uid={data?.uid ?? null}
            mia={data?.respuestas.find((r) => r.encuesta_id === e.id && r.user_id === data.uid) ?? null}
            todas={(data?.respuestas ?? []).filter((r) => r.encuesta_id === e.id)}
            total={data?.conteo[e.id] ?? 0}
            onChange={refrescar}
          />
        ))}
      </div>
    </div>
  );
}

function Tarjeta({ e, editor, mia, todas, total, onChange }: {
  e: Encuesta; editor: boolean; uid: string | null; mia: Respuesta | null; todas: Respuesta[]; total: number; onChange: () => void;
}) {
  const [sel, setSel] = useState<number[]>(mia?.opciones ?? []);
  const [cambiando, setCambiando] = useState(!mia);
  const [verLista, setVerLista] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = abierta(e);

  const elegir = (i: number) => setSel((s) => (e.multiple ? (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]) : [i]));

  const responder = async () => {
    if (sel.length === 0) { toast.error("Elegí una opción"); return; }
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("encuesta_respuestas").upsert(
      { encuesta_id: e.id, user_id: u.user!.id, nombre: await miNombre(), opciones: [...sel].sort(), updated_at: new Date().toISOString() },
      { onConflict: "encuesta_id,user_id" },
    );
    setBusy(false);
    if (error) { toast.error("No se pudo guardar tu respuesta"); return; }
    toast.success("¡Gracias por responder!");
    setCambiando(false);
    onChange();
  };

  const cerrar = async () => {
    const { error } = await supabase.from("encuestas").update({ cerrada: !e.cerrada }).eq("id", e.id);
    if (error) toast.error("No se pudo actualizar"); else onChange();
  };
  const borrar = async () => {
    if (!confirm(`¿Borrar la encuesta «${e.pregunta}» y sus respuestas?`)) return;
    const { error } = await supabase.from("encuestas").delete().eq("id", e.id);
    if (error) toast.error("No se pudo borrar"); else onChange();
  };

  const porOpcion = e.opciones.map((o, i) => ({ o, gente: todas.filter((r) => r.opciones.includes(i)).map((r) => r.nombre ?? "Sin nombre") }));
  const copiar = async () => {
    const txt = [e.pregunta, ...porOpcion.map((p) => `${p.o} (${p.gente.length}): ${p.gente.join(", ") || "—"}`)].join("\n");
    await navigator.clipboard.writeText(txt);
    toast.success("Lista copiada");
  };

  return (
    <div className={cn("rounded-lg border bg-card p-4 shadow-sm", open ? "border-border" : "border-dashed border-border opacity-90")}>
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gold/15 text-gold"><Vote className="size-4" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug">{e.pregunta}</p>
          {e.detalle && <p className="mt-0.5 whitespace-pre-line text-sm text-muted-foreground">{e.detalle}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Users className="size-3.5" aria-hidden /> {total} {total === 1 ? "respuesta" : "respuestas"}</span>
            {open ? (e.cierra && <span>Responde hasta el {fechaCorta(e.cierra)}</span>) : <span className="inline-flex items-center gap-1 font-medium"><Lock className="size-3.5" aria-hidden /> Cerrada</span>}
            {e.multiple && open && <span>Podés elegir más de una</span>}
          </p>
        </div>
        {editor && (
          <span className="flex shrink-0 gap-2">
            <button onClick={cerrar} aria-label={e.cerrada ? "Reabrir encuesta" : "Cerrar encuesta"} title={e.cerrada ? "Reabrir" : "Cerrar"} className="text-muted-foreground hover:text-foreground">
              {e.cerrada ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
            </button>
            <button onClick={borrar} aria-label="Borrar encuesta" className="text-muted-foreground hover:text-foreground"><Trash2 className="size-4" /></button>
          </span>
        )}
      </div>

      {/* Responder */}
      {open && cambiando && (
        <div className="mt-3 space-y-2 pl-12">
          <div className="flex flex-wrap gap-2">
            {e.opciones.map((o, i) => (
              <button
                key={i}
                onClick={() => elegir(i)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                  sel.includes(i) ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/60 hover:bg-secondary",
                )}
              >
                {sel.includes(i) && <Check className="size-3.5" aria-hidden />}{o}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={responder} disabled={busy}>Enviar respuesta</Button>
            {mia && <Button size="sm" variant="ghost" onClick={() => { setSel(mia.opciones); setCambiando(false); }}>Cancelar</Button>}
          </div>
        </div>
      )}
      {mia && !cambiando && (
        <p className="mt-3 pl-12 text-sm">
          <span className="text-muted-foreground">Tu respuesta: </span>
          <span className="font-medium">{mia.opciones.map((i) => e.opciones[i]).filter(Boolean).join(", ")}</span>
          {open && <button onClick={() => setCambiando(true)} className="ml-2 text-xs font-medium text-primary hover:underline">Cambiar</button>}
        </p>
      )}
      {!mia && !open && !editor && <p className="mt-3 pl-12 text-sm text-muted-foreground">No respondiste esta encuesta.</p>}

      {/* Resultados y lista (solo admin/senior) */}
      {editor && (
        <div className="mt-3 pl-12">
          <button onClick={() => setVerLista((v) => !v)} className="text-xs font-medium text-primary hover:underline">
            {verLista ? "Ocultar respuestas" : "Ver respuestas"}
          </button>
          {verLista && (
            <div className="mt-2 space-y-2">
              {porOpcion.map((p, i) => {
                const pct = todas.length ? Math.round((p.gente.length / todas.length) * 100) : 0;
                return (
                  <div key={i} className="rounded-md bg-secondary/60 p-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{p.o}</span>
                      <span className="text-muted-foreground">{p.gente.length} · {pct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-background"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                    {p.gente.length > 0 && <p className="mt-1.5 text-xs text-muted-foreground">{p.gente.join(" · ")}</p>}
                  </div>
                );
              })}
              <Button size="sm" variant="outline" onClick={copiar}><ClipboardCopy className="size-4" /> Copiar lista</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function NuevaEncuesta({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [pregunta, setPregunta] = useState("");
  const [detalle, setDetalle] = useState("");
  const [opciones, setOpciones] = useState(["Sí", "No"]);
  const [multiple, setMultiple] = useState(false);
  const [cierra, setCierra] = useState("");
  const [busy, setBusy] = useState(false);

  const guardar = async () => {
    const ops = opciones.map((o) => o.trim()).filter(Boolean);
    if (!pregunta.trim()) { toast.error("Escribí la pregunta"); return; }
    if (ops.length < 2) { toast.error("Poné al menos dos opciones"); return; }
    setBusy(true);
    const { error } = await supabase.from("encuestas").insert({
      pregunta: pregunta.trim(), detalle: detalle.trim() || null, opciones: ops, multiple, cierra: cierra || null, autor: await miNombre(),
    });
    setBusy(false);
    if (error) { toast.error("No se pudo crear la encuesta"); return; }
    toast.success("Encuesta publicada");
    onSaved();
  };

  return (
    <div className="space-y-3 rounded-lg bg-secondary p-3">
      <Input value={pregunta} maxLength={300} onChange={(e) => setPregunta(e.target.value)} placeholder="Pregunta (ej.: ¿Asistís al brindis de fin de año el viernes 18?)" />
      <textarea rows={2} maxLength={1000} value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Detalle (opcional)"
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Opciones</p>
        {opciones.map((o, i) => (
          <div key={i} className="flex gap-2">
            <Input value={o} maxLength={80} onChange={(e) => setOpciones(opciones.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Opción ${i + 1}`} />
            {opciones.length > 2 && (
              <Button size="icon" variant="ghost" aria-label="Quitar opción" onClick={() => setOpciones(opciones.filter((_, j) => j !== i))}><X className="size-4" /></Button>
            )}
          </div>
        ))}
        {opciones.length < 10 && (
          <Button size="sm" variant="ghost" onClick={() => setOpciones([...opciones, ""])}><Plus className="size-4" /> Agregar opción</Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} /> Se puede elegir más de una</label>
        <label className="flex items-center gap-2 text-muted-foreground">Responder hasta
          <Input type="date" className="h-8 w-40" value={cierra} min={hoyCba()} onChange={(e) => setCierra(e.target.value)} />
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button size="sm" onClick={guardar} disabled={busy}>Publicar encuesta</Button>
      </div>
    </div>
  );
}
