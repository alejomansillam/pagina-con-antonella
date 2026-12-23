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
import {
  importarTablero,
  nombreCartera,
  renombrarEquipo,
  tableroQuery,
  type CarteraTablero,
  type Config,
} from "@/lib/tablero";

export const Route = createFileRoute("/_authenticated/tablero")({
  head: () => ({
    meta: [
      { title: "Tablero diario — Mansilla Garzón & Asoc." },
      {
        name: "description",
        content: "Cómo vamos: objetivos del equipo actualizados con la exportación del día.",
      },
    ],
  }),
  component: Tablero,
});

function Tablero() {
  const { data: roles = [] } = useQuery(myRolesQuery);
  const editor = canEdit(roles);
  const { data: carteras = [] } = useQuery(tableroQuery);
  const [cartera, setCartera] = useState<string | null>(null);
  const actual = carteras.find((c) => c.config.codigo === cartera) ?? carteras[0];

  return (
    <div className="space-y-8">
      <header>
        <p className="eyebrow">Seguimiento diario</p>
        <span className="gold-rule mt-3" aria-hidden />
        <h1 className="mt-4 font-display text-4xl">Tablero diario</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Objetivos del mes y avance del padrón vigente de cada abogado, calculados con la
          exportación del día.
        </p>
      </header>

      <ComoVamos cartera={actual?.config.codigo} onCartera={setCartera} />

      {editor && actual && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Carga datos={actual} />
          <Objetivos key={actual.config.codigo} config={actual.config} />
          <NombresEquipos key={`eq-${actual.config.codigo}`} datos={actual} />
        </div>
      )}
    </div>
  );
}

function Carga({ datos }: { datos: CarteraTablero }) {
  const qc = useQueryClient();
  const { config, carga } = datos;
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const cargar = async (file: File) => {
    try {
      const { cuentas, manual } = await importarTablero(
        file,
        config.codigo,
        setProgress,
        config.equipo_defecto,
      );
      toast.success(
        `${nombreCartera(config)} actualizado: ${cuentas.toLocaleString("es-AR")} cuentas` +
          (manual?.cobrado != null ? " · cobranza tomada del Excel" : "") +
          (manual?.planes_excel?.["total"] != null
            ? ` · ${manual.planes_excel["total"].toLocaleString("es-AR")} planes de pago (Refinanciaciones Activas)`
            : ""),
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
        <FileSpreadsheet className="size-5 text-gold" aria-hidden /> Actualizar{" "}
        {nombreCartera(config)}
      </h2>
      <p className="text-sm text-muted-foreground">
        Subí el <strong>Tablero de control</strong> o la exportación del día. Las cuentas salen de{" "}
        <strong>Hoja1</strong> y la cobranza, el ranking, los objetivos y los planes de pago
        («Refinanciaciones Activas») de <strong>tablero EQUIPO</strong> (lo que se cargó a mano en
        el Excel). Si no están, los planes activos a hoy se cuentan de Hoja1. Las hojas «antes de
        rotar» se ignoran.
      </p>
      <p className="text-xs text-muted-foreground">
        {carga ? (
          <>
            Última carga: {carga.file_name} ·{" "}
            {new Date(carga.uploaded_at).toLocaleString("es-AR", {
              dateStyle: "short",
              timeStyle: "short",
            })}
            {config.padron &&
              ` · padrón del ${new Date(config.padron + "T12:00").toLocaleDateString("es-AR")}`}
          </>
        ) : (
          "Todavía no se cargó ningún Excel de esta cartera."
        )}{" "}
        Si el Excel es de otro abogado, la carga se frena para no mezclar carteras.
      </p>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.xls,.xlsm,.csv"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && cargar(e.target.files[0])}
      />
      <Button disabled={!!progress} onClick={() => input.current?.click()}>
        {progress ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Upload className="size-4" aria-hidden />
        )}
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
  ["obj_canceladas", "Canceladas"],
] as const;

type Clave =
  | "periodo"
  | "obj_ranking"
  | "ranking"
  | "cobrado"
  | "pct_cobranza"
  | (typeof CAMPOS_PCT)[number][0];
type Form = Record<Clave, string>;

const aPct = (v: number | null) => (v == null ? "" : String(Math.round(v * 100000) / 1000));

/** Nombre de cada equipo del tablero. Sirve sobre todo cuando el Excel no lo trae (la 111). */
function NombresEquipos({ datos }: { datos: CarteraTablero }) {
  const qc = useQueryClient();
  const nombres = datos.equipos.map((e) => e.nombre ?? "Sin equipo");
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(nombres.map((n) => [n, n])),
  );
  const [busy, setBusy] = useState<string | null>(null);
  if (!nombres.length) return null;

  const guardar = async (de: string) => {
    const a = (valores[de] ?? "").trim();
    if (!a || a === de) return;
    setBusy(de);
    try {
      await renombrarEquipo(datos.config.codigo, de, a);
      toast.success(`Equipo renombrado: ${a}`);
      await qc.invalidateQueries({ queryKey: tableroQuery.queryKey });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo renombrar el equipo");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="surface space-y-4 p-6 lg:col-span-2">
      <h2 className="font-display text-xl">
        Nombre de los equipos · {nombreCartera(datos.config)}
      </h2>
      <p className="text-xs text-muted-foreground">
        Si el Excel no trae el equipo, el portal usa el nombre que pongas acá, también en las
        próximas cargas. Si el Excel sí lo trae, en la próxima carga manda el del Excel.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {nombres.map((n) => (
          <div key={n} className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <Label htmlFor={`eq-${n}`} className="text-xs">
                Equipo
              </Label>
              <Input
                id={`eq-${n}`}
                value={valores[n] ?? n}
                onChange={(e) => setValores({ ...valores, [n]: e.target.value })}
              />
            </div>
            <Button
              variant="outline"
              disabled={busy === n || !(valores[n] ?? "").trim() || valores[n]?.trim() === n}
              onClick={() => guardar(n)}
            >
              {busy === n ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Save className="size-4" aria-hidden />
              )}
              Guardar nombre
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}

function Objetivos({ config }: { config: Config }) {
  const qc = useQueryClient();
  const toForm = (c: Config) =>
    ({
      periodo: c.periodo,
      obj_ranking: c.obj_ranking ?? "",
      ranking: c.ranking ?? "",
      cobrado: c.cobrado?.toString() ?? "",
      pct_cobranza: c.pct_cobranza != null ? (c.pct_cobranza * 100).toString() : "",
      obj_contacto: aPct(c.obj_contacto),
      obj_pp: aPct(c.obj_pp),
      obj_pagos: aPct(c.obj_pagos),
      obj_cobranza: aPct(c.obj_cobranza),
      obj_canceladas: aPct(c.obj_canceladas ?? null),
    }) satisfies Form;
  const [f, setF] = useState<Form>(() => toForm(config));
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(toForm(config)), [config]);

  const n = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
  const p100 = (v: string) => {
    const x = n(v);
    return x == null ? null : x / 100;
  };
  const guardar = async () => {
    setBusy(true);
    const { error } = await supabase
      .from("carteras")
      .update({
        periodo: f.periodo || "N1",
        obj_ranking: f.obj_ranking || null,
        ranking: f.ranking || null,
        cobrado: n(f.cobrado),
        pct_cobranza: p100(f.pct_cobranza),
        obj_contacto: p100(f.obj_contacto),
        obj_pp: p100(f.obj_pp),
        obj_pagos: p100(f.obj_pagos),
        obj_cobranza: p100(f.obj_cobranza),
        ...(f.obj_canceladas || config.obj_canceladas != null
          ? { obj_canceladas: p100(f.obj_canceladas) }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("codigo", config.codigo);
    setBusy(false);
    if (error) {
      toast.error("No se pudo guardar");
      return;
    }
    toast.success("Objetivos guardados");
    qc.invalidateQueries({ queryKey: tableroQuery.queryKey });
  };

  const campo = (k: Clave, label: string, sufijo?: string) => (
    <div className="space-y-1">
      <Label htmlFor={k} className="text-xs">
        {label}
        {sufijo && ` (${sufijo})`}
      </Label>
      <Input
        id={k}
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
        inputMode="decimal"
      />
    </div>
  );

  return (
    <section className="surface space-y-4 p-6">
      <h2 className="font-display text-xl">Objetivos y datos manuales · {nombreCartera(config)}</h2>
      <p className="text-xs text-muted-foreground">
        Dejá un objetivo vacío si todavía no está definido.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {campo("periodo", "Período")}
        {CAMPOS_PCT.filter(
          ([k]) =>
            k !== "obj_canceladas" || config.codigo === "111" || config.obj_canceladas != null,
        ).map(([k, l]) => campo(k, l, "%"))}
        {campo("obj_ranking", "Objetivo de ranking")}
        {campo("ranking", "Ranking actual")}
        {campo("cobrado", "Cobrado a la fecha", "$")}
        {campo("pct_cobranza", "Cobranza s/ padrón actual", "%")}
      </div>
      <p className="text-xs text-muted-foreground">
        Se completan solos al subir el Excel (hoja tablero EQUIPO). Si cambiás algo acá, la próxima
        carga del Excel lo reemplaza.
      </p>
      <Button onClick={guardar} disabled={busy}>
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Save className="size-4" aria-hidden />
        )}
        Guardar
      </Button>
    </section>
  );
}
