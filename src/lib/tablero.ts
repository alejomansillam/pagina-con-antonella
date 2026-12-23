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

/** Cartera (abogado) con sus objetivos y datos manuales. Objetivo null = sin objetivo definido. */
export type Config = {
  codigo: string;
  vuelta: string | null;
  senior: string | null;
  orden: number;
  periodo: string;
  padron: string | null;
  obj_contacto: number | null;
  obj_pp: number | null;
  obj_pagos: number | null;
  obj_cobranza: number | null;
  /** Solo carteras cuyo Excel trae la fila «Canceladas» (hoy, la 111). */
  obj_canceladas?: number | null;
  obj_ranking: string | null;
  cobrado: number | null;
  pct_cobranza: number | null;
  ranking: string | null;
  /** «Refinanciaciones Activas» cargadas a mano en el Excel: { "Equipo A": 274, …, total: 718 }. */
  planes_excel?: Record<string, number> | null;
  updated_at: string;
};

export type CarteraTablero = {
  config: Config;
  total: Fila | null;
  equipos: Fila[];
  carga: { file_name: string | null; row_count: number | null; uploaded_at: string } | null;
};

export const tableroQuery = {
  queryKey: ["tablero"] as const,
  queryFn: async (): Promise<CarteraTablero[]> => {
    const [res, cfg, imp] = await Promise.all([
      supabase.rpc("tablero_resumen"),
      supabase.from("carteras").select("*").order("orden"),
      supabase.from("data_imports").select("kind, file_name, row_count, uploaded_at").like("kind", "tablero:%"),
    ]);
    if (res.error) throw res.error;
    if (cfg.error) throw cfg.error;
    const filas = (res.data ?? []) as (Fila & { cartera: string })[];
    const orden = (a: Fila, b: Fila) => (a.nombre ?? "").localeCompare(b.nombre ?? "");
    return ((cfg.data ?? []) as Config[]).map((config) => {
      const propias = filas.filter((f) => f.cartera === config.codigo);
      return {
        config,
        total: propias.find((f) => f.nivel === "total") ?? null,
        equipos: propias.filter((f) => f.nivel === "equipo").sort(orden),
        carga: (imp.data ?? []).find((d) => d.kind === `tablero:${config.codigo}`) ?? null,
      };
    });
  },
};

export type FotoHistorial = {
  cartera: string;
  fecha: string;
  equipo: string;
  gestionadas: number;
  positivos: number;
  planes: number;
  pagos: number;
};

/** Últimas fotos diarias (totales por cartera y equipo) para comparar con la carga anterior. */
export const historialQuery = {
  queryKey: ["tablero_historial"] as const,
  queryFn: async (): Promise<FotoHistorial[]> => {
    const { data, error } = await supabase
      .from("tablero_historial")
      .select("cartera, fecha, equipo, gestionadas, positivos, planes, pagos")
      .order("fecha", { ascending: false })
      .limit(300);
    if (error) return [];
    return (data ?? []) as FotoHistorial[];
  },
};

export type Avance = { desde: string; gestionadas: number; positivos: number; planes: number; pagos: number };

/** Qué subió entre la última foto y la anterior (equipo "" = total de la cartera). Solo valores positivos. */
export function avanceDesdeAnterior(fotos: FotoHistorial[], cartera: string, equipo = ""): Avance | null {
  const propias = fotos.filter((f) => f.cartera === cartera && f.equipo === equipo).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const [hoy, antes] = propias;
  if (!hoy || !antes) return null;
  const d = (k: "gestionadas" | "positivos" | "planes" | "pagos") => Math.max(0, hoy[k] - antes[k]);
  const a = { desde: antes.fecha, gestionadas: d("gestionadas"), positivos: d("positivos"), planes: d("planes"), pagos: d("pagos") };
  return a.gestionadas || a.positivos || a.planes || a.pagos ? a : null;
}

/** Cartera y equipo del usuario, según su usuario de GM en la exportación. */
export const miEquipoQuery = {
  queryKey: ["mi_equipo"] as const,
  queryFn: async (): Promise<{ cartera: string; equipo: string | null } | null> => {
    const { data, error } = await supabase.rpc("mi_equipo");
    if (error) return null;
    return ((data ?? []) as { cartera: string; equipo: string | null }[])[0] ?? null;
  },
  staleTime: 10 * 60_000,
};

export const nombreCartera = (c: Pick<Config, "codigo" | "vuelta">) =>
  `Abogado ${c.codigo}${c.vuelta ? ` · ${c.vuelta}` : ""}`;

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
export function estado(vamos: number | null, objetivo: number | null): Estado {
  if (vamos == null || !objetivo) return "sin";
  const r = vamos / objetivo;
  return r >= 1 ? "ok" : r >= 0.9 ? "cerca" : "bajo";
}

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

/** Nombre y fecha del padrón en curso, p. ej. «Padrón Noviembre 2026 · 26/11/2026». */
export function padronInfo(padron: string | null | undefined) {
  if (!padron) return null;
  const [y, m, d] = padron.split("-").map(Number);
  if (!y || !m || !d) return null;
  return {
    nombre: `Padrón ${MESES[m - 1]} ${y}`,
    fecha: `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`,
  };
}

/** Días hábiles desde hoy (inclusive) hasta el cierre (inclusive), sin fines de semana ni feriados. */
export function finDeMes(hoy = new Date()) {
  return new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0, 12);
}

/**
 * Ritmo del mes: qué parte del mes hábil ya pasó (antes de hoy).
 * Ej.: el día hábil 6 de 21 → transcurridos 5, fracción 5/21 ≈ 24 %: a hoy deberíamos llevar el 24 % de cada meta.
 */
export function ritmoMes(hoy = new Date()) {
  const inicio = isoDate(new Date(hoy.getFullYear(), hoy.getMonth(), 1, 12));
  const total = diasHabilesDesde(inicio, isoDate(finDeMes(hoy)));
  const restantes = diasHabilesDesde(isoDate(hoy), isoDate(finDeMes(hoy)));
  const transcurridos = Math.max(0, total - restantes);
  return { total, restantes, transcurridos, diaHabil: transcurridos + 1, fraccion: total ? transcurridos / total : 0 };
}

function diasHabilesDesde(desde: string, hasta: string) {
  const d = new Date(desde + "T12:00");
  const end = new Date(hasta + "T12:00");
  let n = 0;
  while (d <= end && n < 400) {
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6 && !HOLIDAYS[isoDate(d)]) n++;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

export type EstadoRitmo = "al_dia" | "cerca" | "debajo" | "sin";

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
  /** null = sin objetivo definido para esta cartera. */
  objetivo: number | null;
  vamos: number | null;
  /** Avance sobre la meta (vamos ÷ objetivo), 0–1+. */
  avance: number | null;
  /** Lo que falta para la meta: cuentas o pesos. null = sin datos. */
  falta: number | null;
  /** Lo que falta para llegar al 90% de la meta (zona premio). 0 = ya está. */
  faltaPremio: number | null;
  unidad: "cuentas" | "$";
  estado: Estado;
  /** Cuánto falta para ir al ritmo esperado a hoy (0 = al día). null = sin objetivo o sin datos. */
  faltaRitmo: number | null;
  ritmo: EstadoRitmo;
};

export const ZONA_PREMIO = 0.9;

/** Indicadores «Cómo vamos» con las mismas fórmulas del Excel. Sin objetivo: solo se muestra cómo vamos. */
const estadoRitmo = (actual: number | null, esperado: number | null): EstadoRitmo => {
  if (actual == null || esperado == null) return "sin";
  if (actual >= esperado) return "al_dia";
  return esperado > 0 && actual / esperado >= 0.9 ? "cerca" : "debajo";
};

export function indicadores(t: Fila | null, c: Config | null, fraccion = ritmoMes().fraccion): Indicador[] {
  if (!c) return [];
  const padron = t?.padron ?? 0;
  const cuentas = (clave: string, nombre: string, obj: number | null, actual: number): Indicador => {
    const vamos = ratio(actual, padron);
    const esperado = padron && obj ? padron * obj * fraccion : null;
    return {
      clave, nombre, objetivo: obj, vamos, unidad: "cuentas",
      avance: obj ? ratio(vamos, obj) : null,
      falta: padron && obj ? Math.max(0, Math.ceil(padron * obj - actual)) : null,
      faltaPremio: padron && obj ? Math.max(0, Math.ceil(padron * obj * ZONA_PREMIO - actual)) : null,
      estado: estado(vamos, obj),
      faltaRitmo: esperado == null ? null : Math.max(0, Math.ceil(esperado - actual)),
      ritmo: estadoRitmo(padron ? actual : null, esperado),
    };
  };
  const cob = c.pct_cobranza;
  const oc = c.obj_cobranza;
  const faltaCob = c.cobrado != null && cob && oc ? Math.max(0, (c.cobrado * oc) / cob - c.cobrado) : null;
  const premioCob = c.cobrado != null && cob && oc ? Math.max(0, (c.cobrado * oc * ZONA_PREMIO) / cob - c.cobrado) : null;
  return [
    cuentas("contacto", "Contacto positivo", c.obj_contacto, t?.positivos ?? 0),
    cuentas("pp", "Cuentas con PP activo", c.obj_pp, t?.planes ?? 0),
    cuentas("pagos", "Cuentas con pagos", c.obj_pagos, t?.pagos ?? 0),
    ...(c.obj_canceladas ? [cuentas("canceladas", "Canceladas", c.obj_canceladas, t?.cancelan ?? 0)] : []),
    {
      clave: "cobranza", nombre: "Cobranza sobre el padrón", objetivo: oc, vamos: cob, unidad: "$",
      avance: oc ? ratio(cob, oc) : null, falta: faltaCob, faltaPremio: premioCob, estado: estado(cob, oc),
      faltaRitmo: c.cobrado != null && cob && oc ? Math.max(0, (c.cobrado * oc * fraccion) / cob - c.cobrado) : null,
      ritmo: estadoRitmo(cob, oc ? oc * fraccion : null),
    },
  ];
}

export const tieneObjetivos = (c: Config | null) =>
  !!c && [c.obj_contacto, c.obj_pp, c.obj_pagos, c.obj_cobranza, c.obj_canceladas].some((v) => v != null && v > 0);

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
    const abogados = new Set<string>();
    for (const r of filas) {
      if (vacio(r["Nro_doc"])) continue;
      if (uno(r["Desasignada"])) continue;
      // «A0111» y «A1135» → «111» y «1135»: se comparan sin ceros a la izquierda.
      const ab = String(r["Abogado"] ?? "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
      if (ab) abogados.add(ab);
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
        // Plan activo a hoy: tiene cuota a vencer, la cuenta no canceló y el plan no figura caído.
        plan:
          !vacio(r["Fecha_vto_cuota"]) &&
          !uno(r["Cancela deuda"]) &&
          !/ca[ií]d/i.test(String(r["Situación"] ?? "")),
        con_pago: !vacio(r["Ultimo pago"]),
        cancela: uno(r["Cancela deuda"]),
        deuda: Number(r["Deuda"]) || 0,
      });
    }
    // Un DNI repetido rompe la carga en la base: queda la última fila de cada uno.
    const unicas = [...new Map(cuentas.map((c) => [c.nro_doc, c])).values()];
    return { hoja, cuentas: unicas, total: filas.length, padron, abogados: [...abogados] };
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
  const obj = (re: RegExp, k: "obj_contacto" | "obj_pp" | "obj_pagos" | "obj_cobranza" | "obj_canceladas") => {
    const i = fila(re);
    const v = i >= 0 ? numero(g[i]?.[M]) : null;
    if (v != null && v > 0 && v < 1) out[k] = v;
    return i;
  };
  obj(/contacto positivo/i, "obj_contacto");
  obj(/pp activo/i, "obj_pp");
  obj(/cuentas con pagos/i, "obj_pagos");
  obj(/^\s*canceladas/i, "obj_canceladas");
  const ic = obj(/cobranza/i, "obj_cobranza");
  if (ic >= 0) {
    const pctCob = numero(g[ic]?.[O]);
    const cobrado = numero(g[ic - 1]?.[L]);
    if (pctCob != null) out.pct_cobranza = pctCob;
    if (cobrado != null) out.cobrado = cobrado;
  }
  out.planes_excel = leerRefinanciaciones(g);
  const ir = fila(/ranking/i);
  if (ir >= 0) {
    const meta = String(g[ir]?.[M] ?? "").trim();
    const actual = String(g[ir]?.[O] ?? "").trim();
    if (meta) out.obj_ranking = meta;
    out.ranking = actual && actual !== "-" ? actual : null;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Planes de pago tal como los registra quien arma el Excel: columna «Refinanciaciones Activas» de la tabla por
 * equipo (misma fila que el equipo en la col. A, igual que la fórmula del Excel). null = no está cargada.
 */
function leerRefinanciaciones(g: unknown[][]): Record<string, number> | null {
  const h = g.findIndex((r) => r?.some((v) => /refina/i.test(String(v ?? ""))) && /etiquetas/i.test(String(r?.[0] ?? "")));
  if (h < 0) return null;
  const col = (g[h] ?? []).findIndex((v) => /refina/i.test(String(v ?? "")));
  const out: Record<string, number> = {};
  for (let i = h + 1; i < g.length; i++) {
    const etiqueta = String(g[i]?.[0] ?? "").trim();
    if (!etiqueta) break;
    const v = g[i]?.[col];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    if (/total/i.test(etiqueta)) { out["total"] = v; break; }
    out[etiqueta] = v;
  }
  if (out["total"] == null && Object.keys(out).length) out["total"] = Object.values(out).reduce((a, b) => a + b, 0);
  return Object.keys(out).length ? out : null;
}

/** Guarda en la cartera lo cargado a mano en el Excel. Si la base todavía no tiene la columna de planes, sigue sin ella. */
async function guardarManual(cartera: string, manual: Partial<Config>) {
  const upd = (m: Partial<Config>) =>
    supabase.from("carteras").update({ ...m, updated_at: new Date().toISOString() } as never).eq("codigo", cartera);
  let datos: Record<string, unknown> = { ...manual };
  let { error } = await upd(datos as Partial<Config>);
  for (const col of ["planes_excel", "obj_canceladas"]) {
    if (error && error.message.includes(col)) {
      const { [col]: _omit, ...resto } = datos;
      datos = resto;
      ({ error } = await upd(datos as Partial<Config>));
    }
  }
  if (error) throw error;
}

export async function importarTablero(file: File, cartera: string, onProgress: (msg: string) => void) {
  onProgress("Leyendo Excel…");
  const { hoja, cuentas, total, padron, abogados } = await leerExportacion(file);
  // Resguardo: que no se cargue el Excel de un abogado en la pestaña de otro
  if (abogados.length && !abogados.includes(cartera.replace(/^0+(?=\d)/, ""))) {
    throw new Error(`Este Excel es del abogado ${abogados.join(", ")}, no del ${cartera}. Elegí la pestaña correcta.`);
  }
  // Primero lo cargado a mano (objetivos, cobranza y planes de pago): así la foto del día ya usa esos planes.
  // Si el Excel no trae «Refinanciaciones Activas», se limpia y se cuentan los planes activos a hoy de Hoja1.
  const manual = { planes_excel: null, obj_canceladas: null, ...(await leerComoVamos(file)) } as Partial<Config>;
  onProgress("Actualizando cobranza, objetivos y planes de pago…");
  await guardarManual(cartera, manual);
  const CHUNK = 2500;
  for (let i = 0; i < cuentas.length; i += CHUNK) {
    onProgress(`Guardando ${Math.min(i + CHUNK, cuentas.length).toLocaleString("es-AR")} de ${cuentas.length.toLocaleString("es-AR")}…`);
    const { error } = await supabase.rpc("import_tablero", {
      _cartera: cartera,
      _rows: cuentas.slice(i, i + CHUNK),
      _reset: i === 0,
      _final: i + CHUNK >= cuentas.length,
      _file_name: `${file.name} · ${hoja}`,
      _total: total,
      _padron: padron,
    });
    if (error) throw error;
  }
  return { cuentas: cuentas.length, manual };
}
