import * as XLSX from "xlsx";

import { supabase } from "@/integrations/supabase/client";
import { HOLIDAYS, isoDate } from "@/lib/feriados";

export type Fila = {
  nivel: string;
  nombre: string | null;
  equipo: string | null;
  padron: number;
  gestionadas: number;
  positivos: number;
  planes: number;
  pagos: number;
  cancelan: number;
  deuda: number;
};

export type Config = {
  periodo: string;
  padron: string | null;
  obj_contacto: number;
  obj_pp: number;
  obj_pagos: number;
  obj_cobranza: number;
  obj_ranking: string;
  cobrado: number | null;
  pct_cobranza: number | null;
  ranking: string | null;
  fin_periodo: string | null;
  updated_at: string;
};

export const tableroQuery = {
  queryKey: ["tablero"] as const,
  queryFn: async () => {
    const [res, cfg, imp] = await Promise.all([
      supabase.rpc("tablero_resumen"),
      supabase.from("tablero_config").select("*").eq("id", 1).maybeSingle(),
      supabase.from("data_imports").select("file_name, row_count, uploaded_at").eq("kind", "tablero").maybeSingle(),
    ]);
    if (res.error) throw res.error;
    const filas = (res.data ?? []) as Fila[];
    const orden = (a: Fila, b: Fila) => (a.nombre ?? "").localeCompare(b.nombre ?? "");
    return {
      total: filas.find((f) => f.nivel === "total") ?? null,
      equipos: filas.filter((f) => f.nivel === "equipo").sort(orden),
      config: (cfg.data ?? null) as Config | null,
      carga: imp.data,
    };
  },
};

/** División segura: sin datos devuelve null (se muestra "—" en vez de #DIV/0!). */
export const ratio = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || !b ? null : a / b;

export const pct = (v: number | null, dec = 1) =>
  v == null ? "—" : `${(v * 100).toLocaleString("es-AR", { minimumFractionDigits: dec, maximumFractionDigits: dec })}%`;

export const num = (v: number) => v.toLocaleString("es-AR");

export const pesos = (v: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(v);

/** Semáforo con los cortes del tablero: menos de 90%, 90% a 100%, más de 100% del objetivo. */
export type Estado = "bajo" | "cerca" | "ok" | "sin";
export function estado(vamos: number | null, objetivo: number): Estado {
  if (vamos == null || !objetivo) return "sin";
  const r = vamos / objetivo;
  return r >= 1 ? "ok" : r >= 0.9 ? "cerca" : "bajo";
}

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

/** Nombre y fecha del padrón en curso, p. ej. «Padrón Noviembre 2026 · 26/11/2026 · Cartera 1135». */
export function padronInfo(padron: string | null | undefined, archivo: string | null | undefined) {
  if (!padron) return null;
  const [y, m, d] = padron.split("-").map(Number);
  if (!y || !m || !d) return null;
  const cartera = archivo?.match(/\b(1\d{3})\b/)?.[1] ?? null;
  return {
    nombre: `Padrón ${MESES[m - 1]} ${y}`,
    fecha: `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`,
    cartera,
  };
}

/** Días hábiles desde hoy (inclusive) hasta el cierre (inclusive), sin fines de semana ni feriados. */
export function finDeMes(hoy = new Date()) {
  return new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0, 12);
}

/** Días hábiles desde hoy (inclusive) hasta el último día del mes (inclusive): el objetivo es mensual. */
export function diasHabilesAlCierre(): number {
  return diasHabilesHasta(isoDate(finDeMes())) ?? 0;
}

export function diasHabilesHasta(fin: string | null | undefined): number | null {
  if (!fin) return null;
  const end = new Date(fin + "T12:00");
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  let n = 0;
  while (d <= end && n < 400) {
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6 && !HOLIDAYS[isoDate(d)]) n++;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

export type Indicador = {
  clave: string;
  nombre: string;
  objetivo: number;
  vamos: number | null;
  /** Avance sobre la meta (vamos ÷ objetivo), 0–1+. */
  avance: number | null;
  /** Lo que falta para la meta: cuentas o pesos. null = sin datos. */
  falta: number | null;
  /** Lo que falta para llegar al 90% de la meta (zona premio). 0 = ya está. */
  faltaPremio: number | null;
  unidad: "cuentas" | "$";
  estado: Estado;
};

export const ZONA_PREMIO = 0.9;

/** Indicadores «Cómo vamos» con las mismas fórmulas del Excel. */
export function indicadores(t: Fila | null, c: Config | null): Indicador[] {
  if (!c) return [];
  const padron = t?.padron ?? 0;
  const cuentas = (clave: string, nombre: string, obj: number, actual: number): Indicador => {
    const vamos = ratio(actual, padron);
    return {
      clave, nombre, objetivo: obj, vamos, unidad: "cuentas",
      avance: ratio(vamos, obj),
      falta: padron ? Math.max(0, Math.ceil(padron * obj - actual)) : null,
      faltaPremio: padron ? Math.max(0, Math.ceil(padron * obj * ZONA_PREMIO - actual)) : null,
      estado: estado(vamos, obj),
    };
  };
  const cob = c.pct_cobranza;
  const faltaCob = c.cobrado != null && cob ? Math.max(0, (c.cobrado * c.obj_cobranza) / cob - c.cobrado) : null;
  const premioCob = c.cobrado != null && cob ? Math.max(0, (c.cobrado * c.obj_cobranza * ZONA_PREMIO) / cob - c.cobrado) : null;
  return [
    cuentas("contacto", "Contacto positivo", c.obj_contacto, t?.positivos ?? 0),
    cuentas("pp", "Cuentas con PP activo", c.obj_pp, t?.planes ?? 0),
    cuentas("pagos", "Cuentas con pagos", c.obj_pagos, t?.pagos ?? 0),
    {
      clave: "cobranza", nombre: "Cobranza sobre el padrón", objetivo: c.obj_cobranza, vamos: cob, unidad: "$",
      avance: ratio(cob, c.obj_cobranza), falta: faltaCob, faltaPremio: premioCob, estado: estado(cob, c.obj_cobranza),
    },
  ];
}

// ---------- Lectura del Excel de exportación ----------

export type CuentaTablero = {
  nro_doc: string;
  responsable: string;
  equipo: string;
  gestionada: boolean;
  positivo: boolean;
  plan: boolean;
  con_pago: boolean;
  cancela: boolean;
  deuda: number;
};

const vacio = (v: unknown) => v == null || String(v).trim() === "";
const uno = (v: unknown) => Number(v) === 1;

/** Elige la hoja de la exportación: «Hoja1» si existe; si no, la primera con Nro_doc y Responsable que no sea histórica. */
export async function leerExportacion(file: File) {
  const buf = await file.arrayBuffer();
  const nombres = XLSX.read(buf, { bookSheets: true }).SheetNames;
  const candidatas = [
    ...nombres.filter((n) => n.trim().toLowerCase() === "hoja1"),
    ...nombres.filter((n) => !/antes|rotar|hist/i.test(n)),
  ];
  for (const hoja of candidatas) {
    const wb = XLSX.read(buf, { sheets: hoja, dense: true });
    const ws = wb.Sheets[hoja];
    if (!ws) continue;
    const filas = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { raw: true, defval: null });
    const head = filas[0];
    if (!head || !("Nro_doc" in head) || !("Responsable" in head)) continue;
    const cuentas: CuentaTablero[] = [];
    let padron: string | null = null;
    for (const r of filas) {
      if (vacio(r["Nro_doc"])) continue;
      if (uno(r["Desasignada"])) continue;
      const fp = r["Padron"];
      if (!padron && typeof fp === "number") {
        const d = XLSX.SSF.parse_date_code(fp);
        padron = `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
      }
      cuentas.push({
        nro_doc: String(r["Nro_doc"]).trim(),
        responsable: String(r["Responsable"] ?? "").trim() || "Sin asignar",
        equipo: String(r["Equipo de Gestión"] ?? "").trim() || "Sin equipo",
        gestionada: !vacio(r["Ultimo llamado"]),
        positivo: uno(r["Resultado llamado"]),
        plan: !vacio(r["ID_plan"]),
        con_pago: !vacio(r["Ultimo pago"]),
        cancela: uno(r["Cancela deuda"]),
        deuda: Number(r["Deuda"]) || 0,
      });
    }
    // Un DNI repetido rompe la carga en la base: queda la última fila de cada uno.
    const unicas = [...new Map(cuentas.map((c) => [c.nro_doc, c])).values()];
    return { hoja, cuentas: unicas, total: filas.length, padron };
  }
  throw new Error("No encontré la hoja de exportación (con columnas Nro_doc y Responsable).");
}

/**
 * Lee la tabla «COMO VAMOS» de la hoja «tablero EQUIPO»: objetivos (col. M), cobranza cargada a mano
 * (cobrado en col. L de la fila anterior a «Cobranza…», % en col. O) y ranking. Ubica las filas por su texto.
 */
export async function leerComoVamos(file: File): Promise<Partial<Config> | null> {
  const buf = await file.arrayBuffer();
  const nombres = XLSX.read(buf, { bookSheets: true }).SheetNames;
  const hoja = nombres.find((n) => /tablero\s*equipo/i.test(n) && !/antes|rotar/i.test(n));
  if (!hoja) return null;
  const ws = XLSX.read(buf, { sheets: hoja, dense: true }).Sheets[hoja];
  if (!ws) return null;
  const g = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null });
  const L = 11, M = 12, N = 13, O = 14;
  const fila = (re: RegExp) => g.findIndex((r) => re.test(String(r?.[N] ?? "")));
  const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const out: Partial<Config> = {};
  const obj = (re: RegExp, k: "obj_contacto" | "obj_pp" | "obj_pagos" | "obj_cobranza") => {
    const i = fila(re);
    const v = i >= 0 ? numero(g[i]?.[M]) : null;
    if (v != null && v > 0 && v < 1) out[k] = v;
    return i;
  };
  obj(/contacto positivo/i, "obj_contacto");
  obj(/pp activo/i, "obj_pp");
  obj(/cuentas con pagos/i, "obj_pagos");
  const ic = obj(/cobranza/i, "obj_cobranza");
  if (ic >= 0) {
    const pctCob = numero(g[ic]?.[O]);
    const cobrado = numero(g[ic - 1]?.[L]);
    if (pctCob != null) out.pct_cobranza = pctCob;
    if (cobrado != null) out.cobrado = cobrado;
  }
  const ir = fila(/ranking/i);
  if (ir >= 0) {
    const meta = String(g[ir]?.[M] ?? "").trim();
    const actual = String(g[ir]?.[O] ?? "").trim();
    if (meta) out.obj_ranking = meta;
    out.ranking = actual && actual !== "-" ? actual : null;
  }
  return Object.keys(out).length ? out : null;
}

export async function importarTablero(file: File, onProgress: (msg: string) => void) {
  onProgress("Leyendo Excel…");
  const { hoja, cuentas, total, padron } = await leerExportacion(file);
  const CHUNK = 2500;
  for (let i = 0; i < cuentas.length; i += CHUNK) {
    onProgress(`Guardando ${Math.min(i + CHUNK, cuentas.length).toLocaleString("es-AR")} de ${cuentas.length.toLocaleString("es-AR")}…`);
    const { error } = await supabase.rpc("import_tablero", {
      _rows: cuentas.slice(i, i + CHUNK),
      _reset: i === 0,
      _final: i + CHUNK >= cuentas.length,
      _file_name: `${file.name} · ${hoja}`,
      _total: total,
      _padron: padron,
    });
    if (error) throw error;
  }
  // Cobranza, ranking y objetivos cargados a mano en «tablero EQUIPO»
  const manual = await leerComoVamos(file);
  if (manual) {
    onProgress("Actualizando cobranza y objetivos…");
    const { error } = await supabase
      .from("tablero_config")
      .update({ ...manual, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) throw error;
  }
  return { cuentas: cuentas.length, manual };
}
