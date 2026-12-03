import * as XLSX from "xlsx";

import { supabase } from "@/integrations/supabase/client";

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
      gestores: filas.filter((f) => f.nivel === "gestor").sort(orden),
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

export type Indicador = {
  clave: string;
  nombre: string;
  objetivo: number;
  vamos: number | null;
  falta: string;
  estado: Estado;
};

/** Indicadores «Cómo vamos» con las mismas fórmulas del Excel. */
export function indicadores(t: Fila | null, c: Config | null): Indicador[] {
  if (!c) return [];
  const padron = t?.padron ?? 0;
  const cuentas = (obj: number, actual: number) => {
    const f = Math.ceil(padron * obj - actual);
    return padron ? (f > 0 ? `${num(f)} cuentas` : "Cumplido") : "—";
  };
  const contacto = ratio(t?.positivos, padron);
  const pp = ratio(t?.planes, padron);
  const pagos = ratio(t?.pagos, padron);
  const cob = c.pct_cobranza;
  let faltaCob = "—";
  if (c.cobrado != null && cob) {
    const f = (c.cobrado * c.obj_cobranza) / cob - c.cobrado;
    faltaCob = f > 0 ? pesos(f) : "Cumplido";
  }
  return [
    { clave: "contacto", nombre: "Contacto positivo", objetivo: c.obj_contacto, vamos: contacto, falta: cuentas(c.obj_contacto, t?.positivos ?? 0), estado: estado(contacto, c.obj_contacto) },
    { clave: "pp", nombre: "Cuentas con PP activo", objetivo: c.obj_pp, vamos: pp, falta: cuentas(c.obj_pp, t?.planes ?? 0), estado: estado(pp, c.obj_pp) },
    { clave: "pagos", nombre: "Cuentas con pagos", objetivo: c.obj_pagos, vamos: pagos, falta: cuentas(c.obj_pagos, t?.pagos ?? 0), estado: estado(pagos, c.obj_pagos) },
    { clave: "cobranza", nombre: "Cobranza sobre el total del padrón", objetivo: c.obj_cobranza, vamos: cob, falta: faltaCob, estado: estado(cob, c.obj_cobranza) },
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
    return { hoja, cuentas, total: filas.length, padron };
  }
  throw new Error("No encontré la hoja de exportación (con columnas Nro_doc y Responsable).");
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
      _file_name: `${file.name} · ${hoja}`,
      _total: total,
      _padron: padron,
    });
    if (error) throw error;
  }
  return cuentas.length;
}
