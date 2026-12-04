import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileSpreadsheet, Loader2, Save, Upload } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ComoVamos } from "@/components/como-vamos";
import { canEdit, myRolesQuery } from "@/lib/roles";
import { importarTablero, tableroQuery, type Config } from "@/lib/tablero";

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

      {editor && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Carga />
          {data?.config && <Objetivos config={data.config} />}
        </div>
      )}
    </div>
  );
}

function Carga() {
  const qc = useQueryClient();
  const { data } = useQuery(tableroQuery);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const cargar = async (file: File) => {
    try {
      const { cuentas, manual } = await importarTablero(file, setProgress);
      toast.success(
        `Tablero actualizado: ${cuentas.toLocaleString("es-AR")} cuentas` +
          (manual?.cobrado != null ? " · cobranza tomada del Excel" : ""),
      );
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
        Subí el <strong>Tablero de control</strong> o la exportación del día. Las cuentas salen de <strong>Hoja1</strong> y la cobranza, el ranking y los objetivos de <strong>tablero EQUIPO</strong> (lo que cargaste a mano en el Excel). Las hojas «antes de rotar» se ignoran.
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

type Clave = "periodo" | "fin_periodo" | "obj_ranking" | "ranking" | "cobrado" | "pct_cobranza" | (typeof CAMPOS_PCT)[number][0];
type Form = Record<Clave, string>;

function Objetivos({ config }: { config: Config }) {
  const qc = useQueryClient();
  const toForm = (c: Config) => ({
    periodo: c.periodo,
    fin_periodo: c.fin_periodo ?? "",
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
        fin_periodo: f.fin_periodo || null,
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
      <Input id={k} type={k === "fin_periodo" ? "date" : "text"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} inputMode={k === "fin_periodo" ? undefined : "decimal"} />
    </div>
  );

  return (
    <section className="surface space-y-4 p-6">
      <h2 className="font-display text-xl">Objetivos y datos manuales</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {campo("periodo", "Período")}
        {campo("fin_periodo", "Cierre del período")}
        {CAMPOS_PCT.map(([k, l]) => campo(k, l, "%"))}
        {campo("obj_ranking", "Objetivo de ranking")}
        {campo("ranking", "Ranking actual")}
        {campo("cobrado", "Cobrado a la fecha", "$")}
        {campo("pct_cobranza", "Cobranza s/ padrón actual", "%")}
      </div>
      <p className="text-xs text-muted-foreground">
        Se completan solos al subir el Excel (hoja tablero EQUIPO). Si cambiás algo acá, la próxima carga del Excel lo reemplaza.
      </p>
      <Button onClick={guardar} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
        Guardar
      </Button>
    </section>
  );
}
