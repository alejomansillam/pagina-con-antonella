import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileSpreadsheet, Loader2, Save, Upload, Users } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ComoVamos } from "@/components/como-vamos";
import { canEdit, myRolesQuery } from "@/lib/roles";
import { importarTablero, num, pct, ratio, tableroQuery, type Config, type Fila } from "@/lib/tablero";

export const Route = createFileRoute("/_authenticated/tablero")({
  head: () => ({
    meta: [
      { title: "Tablero diario — Mansilla Garzón & Asoc." },
      { name: "description", content: "Cómo vamos: objetivos del equipo actualizados con la exportación del día." },
    ],
  }),
  component: Tablero,
});

function Tablero() {
  const { data: roles = [] } = useQuery(myRolesQuery);
  const editor = canEdit(roles);
  const { data } = useQuery(tableroQuery);

  return (
    <div className="space-y-8">
      <header>
        <p className="eyebrow">Seguimiento diario</p>
        <span className="gold-rule mt-3" aria-hidden />
        <h1 className="mt-4 font-display text-4xl">Tablero diario</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Objetivos del período y avance del padrón vigente, calculados con la exportación del día.
        </p>
      </header>

      <ComoVamos />

      {data && (
        <Detalle titulo="Por equipo" filas={[...data.equipos, ...(data.total ? [data.total] : [])]} />
      )}

      {editor && data && data.gestores.length > 0 && (
        <Detalle titulo="Por gestor" filas={data.gestores} gestor nota="Visible solo para admin y senior." />
      )}

      {editor && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Carga />
          {data?.config && <Objetivos config={data.config} />}
        </div>
      )}
    </div>
  );
}

function Detalle({ titulo, filas, gestor, nota }: { titulo: string; filas: Fila[]; gestor?: boolean; nota?: string }) {
  return (
    <section className="surface p-6">
      <h2 className="flex items-center gap-2 font-display text-xl">
        <Users className="size-5 text-gold" aria-hidden /> {titulo}
      </h2>
      {nota && <p className="mt-1 text-xs text-muted-foreground">{nota}</p>}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[46rem] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="py-2 pr-3 font-medium">{gestor ? "Gestor" : "Equipo"}</th>
              {gestor && <th className="py-2 pr-3 font-medium">Equipo</th>}
              <th className="py-2 pr-3 text-right font-medium">Padrón</th>
              <th className="py-2 pr-3 text-right font-medium">Avance</th>
              <th className="py-2 pr-3 text-right font-medium">Faltan gestionar</th>
              <th className="py-2 pr-3 text-right font-medium">Positivo s/ gestionado</th>
              <th className="py-2 pr-3 text-right font-medium">Positivo s/ padrón</th>
              <th className="py-2 pr-3 text-right font-medium">PP activo</th>
              <th className="py-2 text-right font-medium">Con pagos</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={`${f.nivel}-${f.nombre}`} className={f.nivel === "total" ? "font-semibold" : "border-b border-border/60"}>
                <td className="py-2 pr-3">{f.nombre ?? "—"}</td>
                {gestor && <td className="py-2 pr-3 text-muted-foreground">{f.equipo ?? "—"}</td>}
                <td className="py-2 pr-3 text-right tabular-nums">{num(f.padron)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{pct(ratio(f.gestionadas, f.padron))}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(f.padron - f.gestionadas)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{pct(ratio(f.positivos, f.gestionadas))}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{pct(ratio(f.positivos, f.padron))}</td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {num(f.planes)} <span className="text-muted-foreground">· {pct(ratio(f.planes, f.padron))}</span>
                </td>
                <td className="py-2 text-right tabular-nums">
                  {num(f.pagos)} <span className="text-muted-foreground">· {pct(ratio(f.pagos, f.padron), 2)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Carga() {
  const qc = useQueryClient();
  const { data } = useQuery(tableroQuery);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const cargar = async (file: File) => {
    try {
      const n = await importarTablero(file, setProgress);
      toast.success(`Tablero actualizado: ${n.toLocaleString("es-AR")} cuentas`);
      await qc.invalidateQueries({ queryKey: tableroQuery.queryKey });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar el Excel.");
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <section className="surface space-y-3 p-6">
      <h2 className="flex items-center gap-2 font-display text-xl">
        <FileSpreadsheet className="size-5 text-gold" aria-hidden /> Actualizar el tablero
      </h2>
      <p className="text-sm text-muted-foreground">
        Subí el <strong>Tablero de control</strong> o la exportación del día. Se toma solo la hoja <strong>Hoja1</strong> (las hojas «antes de rotar» se ignoran) y se reemplaza la foto anterior.
      </p>
      {data?.carga && (
        <p className="text-xs text-muted-foreground">
          Última carga: {data.carga.file_name} · {new Date(data.carga.uploaded_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}
          {data.config?.padron && ` · padrón del ${new Date(data.config.padron + "T12:00").toLocaleDateString("es-AR")}`}
        </p>
      )}
      <input ref={input} type="file" accept=".xlsx,.xls,.xlsm,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && cargar(e.target.files[0])} />
      <Button disabled={!!progress} onClick={() => input.current?.click()}>
        {progress ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
        {progress ?? "Subir Excel del día"}
      </Button>
    </section>
  );
}

const CAMPOS_PCT = [
  ["obj_contacto", "Contacto positivo"],
  ["obj_pp", "Cuentas con PP activo"],
  ["obj_pagos", "Cuentas con pagos"],
  ["obj_cobranza", "Cobranza s/ padrón"],
] as const;

type Clave = "periodo" | "obj_ranking" | "ranking" | "cobrado" | "pct_cobranza" | (typeof CAMPOS_PCT)[number][0];
type Form = Record<Clave, string>;

function Objetivos({ config }: { config: Config }) {
  const qc = useQueryClient();
  const toForm = (c: Config) => ({
    periodo: c.periodo,
    obj_ranking: c.obj_ranking,
    ranking: c.ranking ?? "",
    cobrado: c.cobrado?.toString() ?? "",
    pct_cobranza: c.pct_cobranza != null ? (c.pct_cobranza * 100).toString() : "",
    obj_contacto: (c.obj_contacto * 100).toString(),
    obj_pp: (c.obj_pp * 100).toString(),
    obj_pagos: (c.obj_pagos * 100).toString(),
    obj_cobranza: (c.obj_cobranza * 100).toString(),
  }) satisfies Form;
  const [f, setF] = useState<Form>(() => toForm(config));
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(toForm(config)), [config]);

  const n = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
  const p100 = (v: string) => { const x = n(v); return x == null ? null : x / 100; };
  const guardar = async () => {
    setBusy(true);
    const { error } = await supabase
      .from("tablero_config")
      .update({
        periodo: f.periodo || "N1",
        obj_ranking: f.obj_ranking,
        ranking: f.ranking || null,
        cobrado: n(f.cobrado),
        pct_cobranza: p100(f.pct_cobranza),
        obj_contacto: p100(f.obj_contacto) ?? 0,
        obj_pp: p100(f.obj_pp) ?? 0,
        obj_pagos: p100(f.obj_pagos) ?? 0,
        obj_cobranza: p100(f.obj_cobranza) ?? 0,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);
    setBusy(false);
    if (error) { toast.error("No se pudo guardar"); return; }
    toast.success("Objetivos guardados");
    qc.invalidateQueries({ queryKey: tableroQuery.queryKey });
  };

  const campo = (k: Clave, label: string, sufijo?: string) => (
    <div className="space-y-1">
      <Label htmlFor={k} className="text-xs">{label}{sufijo && ` (${sufijo})`}</Label>
      <Input id={k} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} inputMode="decimal" />
    </div>
  );

  return (
    <section className="surface space-y-4 p-6">
      <h2 className="font-display text-xl">Objetivos y datos manuales</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {campo("periodo", "Período")}
        {CAMPOS_PCT.map(([k, l]) => campo(k, l, "%"))}
        {campo("obj_ranking", "Objetivo de ranking")}
        {campo("ranking", "Ranking actual")}
        {campo("cobrado", "Cobrado a la fecha", "$")}
        {campo("pct_cobranza", "Cobranza s/ padrón actual", "%")}
      </div>
      <p className="text-xs text-muted-foreground">
        La cobranza y el ranking se cargan a mano hasta sumar el archivo de cobranzas.
      </p>
      <Button onClick={guardar} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
        Guardar
      </Button>
    </section>
  );
}
