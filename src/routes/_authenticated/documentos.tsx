import { useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { CheckCircle2, Copy, Download, FileSpreadsheet, Loader2, Search, ShieldCheck, Upload } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addBusinessDays } from "@/lib/feriados";
import {
  COEF,
  discriminar,
  fechaLarga,
  filaCancelado,
  fmtPesos,
  normalizarDni,
  numALetras,
  parsearMonto,
  pdfConstancia,
  pdfLibreDeuda,
  textoEmail,
  textoLibreDeuda,
  textoWhatsapp,
  type Cancelado,
} from "@/lib/documentos";
import { cn } from "@/lib/utils";
import { canEdit, myRolesQuery } from "@/lib/roles";

const TABS = ["libre", "constancia", "discriminacion"] as const;

export const Route = createFileRoute("/_authenticated/documentos")({
  head: () => ({
    meta: [
      { title: "Documentos — Mansilla Garzón & Asoc." },
      { name: "description", content: "Libre de deuda, constancia de deuda y discriminación de deuda con los formatos oficiales." },
    ],
  }),
  validateSearch: z.object({ tab: z.enum(TABS).optional() }),
  component: Documentos,
});

function Documentos() {
  const { tab = "libre" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <div className="space-y-8">
      <header>
        <p className="eyebrow">Documentos oficiales</p>
        <span className="gold-rule mt-3" aria-hidden />
        <h1 className="mt-4 font-display text-4xl">Documentos</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Libre de deuda, constancia de deuda y discriminación con los formatos oficiales. Buscá por DNI y los datos se completan solos.
        </p>
      </header>
      <Tabs value={tab} onValueChange={(v) => navigate({ search: { tab: v as (typeof TABS)[number] }, replace: true })}>
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="libre">Libre de deuda</TabsTrigger>
          <TabsTrigger value="constancia">Constancia de deuda</TabsTrigger>
          <TabsTrigger value="discriminacion">Discriminación de deuda</TabsTrigger>
        </TabsList>
        <TabsContent value="libre" className="mt-6"><LibreDeuda /></TabsContent>
        <TabsContent value="constancia" className="mt-6"><Constancia /></TabsContent>
        <TabsContent value="discriminacion" className="mt-6"><DiscriminacionTab /></TabsContent>
      </Tabs>
    </div>
  );
}

// ── Búsqueda en padrones (titular y saldo) ───────────────────────────
async function buscarEnPadron(dni: string) {
  const { data } = await supabase
    .from("padron_entries")
    .select("titular, saldo, instancia")
    .in("dni", [dni, dni.padStart(8, "0")])
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0] ?? null;
}

function DniSearch({ onSearch, busy, placeholder = "DNI del cliente" }: { onSearch: (dni: string) => void; busy?: boolean; placeholder?: string }) {
  const [dni, setDni] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const n = normalizarDni(dni);
        if (n) onSearch(n);
      }}
    >
      <Input value={dni} onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={12} placeholder={placeholder} aria-label="DNI" />
      <Button type="submit" disabled={busy || !dni}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Search className="size-4" aria-hidden />}
        Buscar
      </Button>
    </form>
  );
}

// ── Libre de deuda ────────────────────────────────────────────────────
const importQuery = {
  queryKey: ["data-imports", "cancelaciones"] as const,
  queryFn: async () => {
    const { data } = await supabase
      .from("data_imports")
      .select("file_name, row_count, total_rows, uploaded_at, uploaded_by")
      .eq("kind", "cancelaciones")
      .maybeSingle();
    if (!data) return null;
    let por: string | null = null;
    if (data.uploaded_by) {
      const { data: d } = await supabase.from("staff_directory").select("full_name").eq("user_id", data.uploaded_by).maybeSingle();
      por = d?.full_name ?? null;
    }
    return { ...data, por };
  },
};

function LibreDeuda() {
  const { data: base } = useQuery(importQuery);
  const [cur, setCur] = useState<Cancelado | null>(null);
  const [notFound, setNotFound] = useState("");
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState<(Cancelado & { hora: string })[]>([]);

  const buscar = async (dni: string) => {
    setBusy(true); setNotFound(""); setCur(null);
    const { data, error } = await supabase.from("cancelaciones").select("*").eq("dni", dni).maybeSingle();
    setBusy(false);
    if (error) return toast.error("No se pudo buscar. Probá de nuevo.");
    if (!data) return setNotFound(dni);
    setCur(data);
  };

  const generar = async (c: Cancelado) => {
    try {
      await pdfLibreDeuda(c);
      const hora = new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
      setHist((h) => [{ ...c, hora }, ...h.filter((x) => x.dni !== c.dni)].slice(0, 20));
      toast.success("PDF descargado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar el PDF.");
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <div className="space-y-6">
        <section className="surface space-y-4 p-6">
          <h2 className="font-display text-2xl">Buscar cliente</h2>
          {!base?.row_count ? (
            <p className="rounded-lg border border-gold/40 bg-gold/10 px-4 py-3 text-sm">
              Todavía no hay base de cancelados. Cargá <strong>Consulta_Cancela_Deuda.xlsx</strong> abajo.
            </p>
          ) : null}
          <DniSearch onSearch={buscar} busy={busy} />
          {notFound && (
            <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <strong>DNI {notFound} no encontrado</strong> entre los clientes con deuda cancelada.
            </p>
          )}
          {cur && (
            <div className="rise-in space-y-4 rounded-xl border border-border bg-secondary/60 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display text-xl">{cur.apellido}, {cur.nombre}</p>
                <span className="inline-flex items-center gap-1 rounded-full bg-n3 px-2.5 py-0.5 text-xs font-semibold text-n3-foreground">
                  <CheckCircle2 className="size-3.5" aria-hidden /> Deuda cancelada
                </span>
              </div>
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <Field label="Documento" value={`${(cur.tipo_doc ?? "").toUpperCase()} ${cur.dni}`} />
                <Field label="Fecha de cancelación" value={cur.fecha_pago || "s/d"} />
                <Field label="Padrón" value={cur.padron || "s/d"} />
              </dl>
              <p className="rounded-lg bg-card p-4 text-sm leading-relaxed">{textoLibreDeuda(cur)}</p>
              <Button size="lg" onClick={() => generar(cur)}>
                <Download className="size-4" aria-hidden /> Generar PDF
              </Button>
            </div>
          )}
        </section>
        <BaseCancelados base={base} />
      </div>
      <section className="surface h-fit p-6">
        <h2 className="font-display text-xl">Generados en esta sesión</h2>
        {hist.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Cuando generes un documento, aparece acá para volver a descargarlo con un clic.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border text-sm">
            {hist.map((h) => (
              <li key={h.dni}>
                <button className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:text-primary" onClick={() => generar(h)}>
                  <span>{h.apellido}, {h.nombre} <span className="text-muted-foreground">· {h.dni}</span></span>
                  <span className="text-xs text-muted-foreground">{h.hora}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  );
}

const CHUNK = 1000;

function BaseCancelados({ base }: { base: Awaited<ReturnType<typeof importQuery.queryFn>> | undefined }) {
  const qc = useQueryClient();
  const { data: roles = [] } = useQuery(myRolesQuery);
  const editor = canEdit(roles);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  const cargar = async (file: File) => {
    setFallo(null);
    try {
      setProgress("Leyendo el Excel…");
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true, dense: true });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]!]!, { defval: "" });
      if (rows.length && !("Cancela deuda" in rows[0]!)) throw new Error("No encontré la columna \"Cancela deuda\". ¿Es Consulta_Cancela_Deuda.xlsx?");
      // Un DNI puede venir repetido (varios padrones): queda el de pago más reciente.
      const porDni = new Map<string, { fila: NonNullable<ReturnType<typeof filaCancelado>>; t: number }>();
      for (const r of rows) {
        const fila = filaCancelado(r);
        if (!fila) continue;
        const up = r["Ultimo pago"] || r["Fecha_ult_pago"];
        const t = up instanceof Date ? up.getTime() : 0;
        const prev = porDni.get(fila.dni);
        if (!prev || t >= prev.t) porDni.set(fila.dni, { fila, t });
      }
      const cancelados = [...porDni.values()].map((x) => x.fila);
      if (!cancelados.length) throw new Error("El archivo no tiene registros con Cancela deuda = 1.");
      for (let i = 0; i < cancelados.length; i += CHUNK) {
        setProgress(`Guardando ${Math.min(i + CHUNK, cancelados.length).toLocaleString("es-AR")} de ${cancelados.length.toLocaleString("es-AR")}…`);
        const { error } = await supabase.rpc("import_cancelaciones", {
          _rows: cancelados.slice(i, i + CHUNK),
          _reset: i === 0,
          _final: i + CHUNK >= cancelados.length,
          _file_name: file.name,
          _total: rows.length,
        });
        if (error) throw error;
      }
      toast.success(`Base actualizada: ${cancelados.length.toLocaleString("es-AR")} cancelados`);
      await qc.invalidateQueries({ queryKey: importQuery.queryKey });
    } catch (e) {
      const err = e as { message?: string; details?: string; hint?: string; code?: string };
      const msg = [err.message, err.details, err.hint, err.code && `código ${err.code}`].filter(Boolean).join(" · ") || "No se pudo cargar el Excel.";
      console.error("Carga de cancelados", e);
      setFallo(msg);
      toast.error(msg);
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <section className="surface space-y-3 p-6">
      <div className="flex items-center gap-2">
        <FileSpreadsheet className="size-5 text-gold" aria-hidden />
        <h2 className="font-display text-xl">Base de cancelados</h2>
      </div>
      {base?.row_count ? (
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">{base.row_count.toLocaleString("es-AR")} cancelados</strong> de {base.total_rows?.toLocaleString("es-AR")} registros · {base.file_name} · actualizado el{" "}
          {new Date(base.uploaded_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}
          {base.por && ` por ${base.por}`}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {editor ? "Sin base cargada." : "Todavía no se cargó la base. La carga un senior o admin."}
        </p>
      )}
      {editor ? (
        <p className="text-sm text-muted-foreground">
          Subí <strong>Consulta_Cancela_Deuda.xlsx</strong> desde la carpeta de red. Se guardan solo los registros con <strong>Cancela deuda = 1</strong> y queda disponible al instante para todo el estudio.
        </p>
      ) : (
        base?.row_count ? (
          <p className="text-sm text-muted-foreground">Ya está disponible: buscá el DNI arriba. La actualiza un senior o admin.</p>
        ) : null
      )}
      {fallo && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          No se guardó: {fallo}
        </p>
      )}
      {editor && (
        <>
          <input ref={input} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => e.target.files?.[0] && cargar(e.target.files[0])} />
          <Button variant="outline" disabled={!!progress} onClick={() => input.current?.click()}>
            {progress ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
            {progress ?? "Cargar Excel actualizado"}
          </Button>
        </>
      )}
    </section>
  );
}

// ── Constancia de deuda ──────────────────────────────────────────────
const feriadosQuery = {
  queryKey: ["calendar-feriados"] as const,
  queryFn: async () => {
    const { data } = await supabase.from("calendar_events").select("event_date").eq("kind", "feriado");
    return (data ?? []).map((d) => d.event_date);
  },
};

const soloNumeros = (v: string) => Number.parseInt(v.replace(/\D/g, ""), 10) || 0;
const fmtEntero = (v: string) => { const n = soloNumeros(v); return n ? n.toLocaleString("es-AR") : ""; };

function Constancia() {
  const { data: feriados = [] } = useQuery(feriadosQuery);
  const [f, setF] = useState({ nombre: "", dni: "", total: "", cancelatorio: "" });
  const [dias, setDias] = useState<10 | 15>(10);
  const [busy, setBusy] = useState(false);
  const hoy = useMemo(() => new Date(), []);
  const plazo = useMemo(() => addBusinessDays(hoy, dias, feriados), [hoy, dias, feriados]);
  const total = soloNumeros(f.total), cancelatorio = soloNumeros(f.cancelatorio);
  const listo = f.nombre.trim() && f.dni && total && cancelatorio;

  const buscar = async (dni: string) => {
    setBusy(true);
    const p = await buscarEnPadron(dni);
    setBusy(false);
    setF((v) => ({ ...v, dni, nombre: p?.titular ?? v.nombre, total: p?.saldo ? Math.round(p.saldo).toLocaleString("es-AR") : v.total }));
    if (p) toast.success(`Encontrado en padrón ${p.instancia}`);
    else toast.info("No está en los padrones cargados: completá los datos a mano.");
  };

  const generar = async () => {
    if (!listo) {
      toast.error("Completá todos los campos.");
      return;
    }
    try {
      await pdfConstancia({ nombre: f.nombre.trim(), dni: f.dni, total, cancelatorio, hoy, plazo });
      toast.success("PDF descargado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar el PDF.");
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <section className="surface space-y-5 p-6">
        <h2 className="font-display text-2xl">Datos del cliente</h2>
        <DniSearch onSearch={buscar} busy={busy} placeholder="Buscar en padrones por DNI (opcional)" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="cd-nombre">Apellido y nombre completo</Label>
            <Input id="cd-nombre" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Ej: Mendoza Jesús Maximiliano" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cd-dni">DNI</Label>
            <Input id="cd-dni" inputMode="numeric" maxLength={10} value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value.replace(/\D/g, "") })} placeholder="Ej: 34387285" />
          </div>
          <div />
          <MontoInput id="cd-total" label="Monto total de deuda" value={f.total} onChange={(v) => setF({ ...f, total: fmtEntero(v) })} n={total} />
          <MontoInput id="cd-can" label="Monto cancelatorio ofrecido" value={f.cancelatorio} onChange={(v) => setF({ ...f, cancelatorio: fmtEntero(v) })} n={cancelatorio} />
        </div>
      </section>
      <section className="surface h-fit space-y-4 p-6">
        <h2 className="font-display text-xl">Fechas del documento</h2>
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">Fecha de emisión</span><span className="font-medium">{fechaLarga(hoy)}</span></div>
        <div className="space-y-2">
          <span className="text-sm text-muted-foreground">Plazo límite</span>
          <div className="flex gap-2">
            {([10, 15] as const).map((n) => (
              <button
                key={n}
                onClick={() => setDias(n)}
                className={cn("flex-1 rounded-lg border px-3 py-2 text-sm transition-colors", dias === n ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary")}
              >
                {n === 10 ? "10 días hábiles" : "Excepción: 15"}
              </button>
            ))}
          </div>
          <p className="text-right font-medium">{fechaLarga(plazo)}</p>
        </div>
        <Button size="lg" className="w-full" disabled={!listo} onClick={generar}>
          <Download className="size-4" aria-hidden /> Generar PDF
        </Button>
        <p className="text-xs text-muted-foreground">
          El plazo por defecto es de 10 días hábiles (descuenta fines de semana y feriados del calendario). Usá la excepción de 15 solo cuando corresponda.
        </p>
      </section>
    </div>
  );
}

function MontoInput({ id, label, value, onChange, n }: { id: string; label: string; value: string; onChange: (v: string) => void; n: number }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} placeholder="10.460.500" />
      {n > 0 && <p className="text-xs text-gold"><strong>${n.toLocaleString("es-AR")}</strong> — PESOS {numALetras(n).toUpperCase()}</p>}
    </div>
  );
}

// ── Discriminación de deuda ──────────────────────────────────────────
function DiscriminacionTab() {
  const [totalRaw, setTotalRaw] = useState("");
  const [capitalRaw, setCapitalRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [calc, setCalc] = useState<ReturnType<typeof discriminar> | null>(null);
  const total = parsearMonto(totalRaw), capital = parsearMonto(capitalRaw);

  const buscar = async (dni: string) => {
    setBusy(true);
    const p = await buscarEnPadron(dni);
    setBusy(false);
    if (p?.saldo) {
      setTotalRaw(p.saldo.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      toast.success(`${p.titular ?? "Cliente"} · padrón ${p.instancia}: total cargado`);
    } else toast.info("No está en los padrones cargados: ingresá el total a mano.");
  };

  const copiar = async (texto: string, que: string) => {
    await navigator.clipboard.writeText(texto);
    toast.success(`Copiado para ${que}`);
  };

  const r = calc && typeof calc !== "string" ? calc : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <section className="surface space-y-5 p-6">
        <h2 className="font-display text-2xl">Datos de entrada</h2>
        <DniSearch onSearch={buscar} busy={busy} placeholder="Traer total desde padrones por DNI (opcional)" />
        <MontoLibre id="d-total" label="Total informado al deudor" value={totalRaw} onChange={setTotalRaw} n={total} placeholder="Ej: $ 3.288.261,86" />
        <MontoLibre id="d-capital" label="Capital original" value={capitalRaw} onChange={setCapitalRaw} n={capital} placeholder="Ej: $ 1.500.000,00" />
        <div className="flex gap-2">
          <Button onClick={() => setCalc(discriminar(total, capital))}>Calcular discriminación</Button>
          <Button variant="outline" onClick={() => { setTotalRaw(""); setCapitalRaw(""); setCalc(null); }}>Limpiar</Button>
        </div>
        {typeof calc === "string" && <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">⚠ {calc}</p>}
        {r && (
          <div className="rise-in space-y-3">
            <div className="divide-y divide-border rounded-xl border border-border">
              <Linea label="Capital" value={r.capital} />
              <Linea label="Intereses" value={r.intereses} />
              <Linea label="Honorarios" value={r.honorarios} />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-primary px-5 py-4 text-primary-foreground">
              <span className="text-sm uppercase tracking-wide">Total</span>
              <span className="font-display text-2xl">{fmtPesos(r.total)}</span>
            </div>
            <p className={cn("rounded-lg px-4 py-2 text-sm font-medium", r.diff < 0.01 ? "bg-n3 text-n3-foreground" : "bg-destructive/10 text-destructive")}>
              {r.diff < 0.01 ? "✔ Verificación correcta: la suma coincide con el total informado." : `✘ Diferencia de ${fmtPesos(r.diff)}. Revisá los datos.`}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button className="bg-[#25D366] text-white hover:bg-[#1da851]" onClick={() => copiar(textoWhatsapp(r), "WhatsApp")}>
                <Copy className="size-4" aria-hidden /> Copiar para WhatsApp
              </Button>
              <Button variant="outline" onClick={() => copiar(textoEmail(r), "email")}>
                <Copy className="size-4" aria-hidden /> Copiar para Email
              </Button>
            </div>
          </div>
        )}
      </section>
      <section className="surface h-fit space-y-2 p-6 text-sm">
        <div className="flex items-center gap-2"><ShieldCheck className="size-5 text-gold" aria-hidden /><h2 className="font-display text-xl">Metodología de cálculo</h2></div>
        <p><strong>1.</strong> Capital + Intereses = Total ÷ {COEF.toLocaleString("es-AR")}</p>
        <p><strong>2.</strong> Intereses = (Capital + Intereses) − Capital</p>
        <p><strong>3.</strong> Honorarios = Total − (Capital + Intereses)</p>
        <p><strong>4.</strong> Verificación: Capital + Intereses + Honorarios = Total</p>
      </section>
    </div>
  );
}

function MontoLibre({ id, label, value, onChange, n, placeholder }: { id: string; label: string; value: string; onChange: (v: string) => void; n: number; placeholder: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" />
      <p className="min-h-4 text-xs font-semibold text-gold">{n > 0 ? fmtPesos(n) : ""}</p>
    </div>
  );
}

function Linea({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between px-5 py-3">
      <span className="text-sm uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{fmtPesos(value)}</span>
    </div>
  );
}
