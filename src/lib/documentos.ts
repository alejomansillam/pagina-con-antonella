// Documentos oficiales: Libre deuda y Certificación de deuda (modelos Naranja X, dic 2026) y Discriminación.
// Textos, cálculos y diseño del PDF portados de las versiones oficiales en HTML.
import { jsPDF } from "jspdf";

import { supabase } from "@/integrations/supabase/client";

// ── Imágenes (firmas y logos) ─────────────────────────────────────────
// Viven en la tabla privada "document_assets": solo el equipo logueado las ve.
const ASSET_KEYS = ["franja", "logoNaranja", "firmaNaranja", "logoMG", "firmaMG"] as const;
export type Assets = Record<(typeof ASSET_KEYS)[number], string>;

let assetsPromise: Promise<Assets> | null = null;

export function loadAssets(): Promise<Assets> {
  assetsPromise ??= (async () => {
    const { data, error } = await supabase.from("document_assets").select("key, data_url");
    const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.data_url]));
    if (error || ASSET_KEYS.some((k) => !map[k])) throw new Error("Faltan las firmas y logos de los documentos.");
    return map as Assets;
  })().catch((e) => {
    assetsPromise = null;
    throw e;
  });
  return assetsPromise;
}

// ── Utilidades ────────────────────────────────────────────────────────
const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];

export const fechaLarga = (d: Date) => `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;

export const normalizarDni = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");

const UNIDADES = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CENTENAS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

/** 0–999. `apocope` = antes de "mil"/"millones" ("un", "veintiún", "treinta y un"). */
function centenas(n: number, apocope: boolean): string {
  if (n === 100) return "cien";
  const c = Math.floor(n / 100), r = n % 100;
  let resto = "";
  if (r < 30) resto = UNIDADES[r]!;
  else resto = DECENAS[Math.floor(r / 10)]! + (r % 10 ? ` y ${UNIDADES[r % 10]}` : "");
  if (apocope) resto = resto.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
  return [CENTENAS[c], resto].filter(Boolean).join(" ");
}

/** Entero en letras (minúsculas, con tildes). */
export function numALetras(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (n === 0) return "cero";
  const millones = Math.floor(n / 1_000_000), miles = Math.floor((n % 1_000_000) / 1000), resto = n % 1000;
  const partes: string[] = [];
  if (millones) partes.push(millones === 1 ? "un millón" : `${numALetras(millones).replace(/veintiuno$/, "veintiún").replace(/uno$/, "un")} millones`);
  if (miles) partes.push(miles === 1 ? "mil" : `${centenas(miles, true)} mil`);
  if (resto) partes.push(centenas(resto, false));
  return (num < 0 ? "menos " : "") + partes.join(" ");
}

/** Importe en letras como en la certificación: "SIETE MILLONES ... CON CUARENTA Y SIETE CENTAVOS". */
export function montoEnLetras(monto: number): string {
  const cent = Math.round(monto * 100);
  const ent = Math.floor(cent / 100), c = cent % 100;
  return (numALetras(ent) + (c ? ` con ${numALetras(c)} centavos` : "")).toUpperCase();
}

const MES_CORTO = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];
/** Fecha del encabezado de los modelos Naranja X: 02/NOV/26. */
export const fechaCorta = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${MES_CORTO[d.getMonth()]}/${String(d.getFullYear()).slice(-2)}`;

/** "2/11/2026" → "02/11/2026"; deja igual lo que no sea dd/mm/aaaa. */
const fechaDDMMAAAA = (s: string) => {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return s.trim();
  const y = m[3]!.length === 2 ? `20${m[3]}` : m[3];
  return `${m[1]!.padStart(2, "0")}/${m[2]!.padStart(2, "0")}/${y}`;
};

export const fmtImporte = (n: number) => n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Fecha del Excel (texto, fecha o número de serie) en formato dd/mm/aaaa. */
export function fechaExcel(val: unknown): string {
  if (val === null || val === undefined || val === "" || val === 0) return "s/d";
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? "s/d" : val.toLocaleDateString("es-AR");
  if (typeof val === "number") {
    const d = new Date(Math.round((val - 25569) * 86400 * 1000));
    return Number.isNaN(d.getTime()) ? "s/d" : d.toLocaleDateString("es-AR");
  }
  const s = String(val).trim();
  if (!s || s === "0") return "s/d";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("es-AR");
}

/** Convierte una fila de Consulta_Cancela_Deuda.xlsx; devuelve null si no canceló. */
export function filaCancelado(r: Record<string, unknown>) {
  if (String(r["Cancela deuda"] ?? "").trim() !== "1") return null;
  const dni = normalizarDni(r["Nro_doc"]);
  if (!dni) return null;
  const padronRaw = r["Padron"];
  const txt = String(r["Ultimo pago Texto"] ?? "").trim();
  return {
    dni,
    tipo: String(r["Tipo_doc"] ?? "").trim(),
    apellido: String(r["Apellido"] ?? "").trim(),
    nombre: String(r["Nombre"] ?? "").trim(),
    padron: padronRaw instanceof Date ? (Number.isNaN(padronRaw.getTime()) ? "" : padronRaw.toLocaleDateString("es-AR")) : String(padronRaw ?? "").trim(),
    fecha: txt && !txt.startsWith("=") ? txt : fechaExcel(r["Ultimo pago"] || r["Fecha_ult_pago"] || ""),
  };
}

// ── Modelos Naranja X (Libre deuda y Certificación de deuda) ─────────
const NARANJA = { firmante: "Alejandro Lazzuri", cargo: "Gerente de Mora", telefono: "0810-333-6272", web: "www.naranjax.com" };

type Seg = { t: string; b?: boolean };
const plano = (segs: Seg[]) => segs.map((s) => s.t).join("");

/** Párrafo justificado con tramos en negrita. Devuelve la nueva y. */
function parrafo(d: jsPDF, segs: Seg[], x: number, y: number, w: number, lh: number, justificar = true): number {
  const words = segs.flatMap((s) => s.t.split(/\s+/).filter(Boolean).map((t) => ({ t, b: !!s.b })));
  const ancho = (p: { t: string; b: boolean }) => { d.setFont("helvetica", p.b ? "bold" : "normal"); return d.getTextWidth(p.t); };
  d.setFont("helvetica", "normal");
  const sp = d.getTextWidth(" ");
  const lines: (typeof words)[] = [];
  let cur: typeof words = [], cw = 0;
  for (const p of words) {
    const pw = ancho(p);
    if (cur.length && cw + sp + pw > w) { lines.push(cur); cur = []; cw = 0; }
    cw += (cur.length ? sp : 0) + pw;
    cur.push(p);
  }
  if (cur.length) lines.push(cur);
  lines.forEach((ln, i) => {
    const total = ln.reduce((a, p) => a + ancho(p), 0);
    const gap = justificar && i < lines.length - 1 && ln.length > 1 ? (w - total) / (ln.length - 1) : sp;
    let cx = x;
    for (const p of ln) {
      d.setFont("helvetica", p.b ? "bold" : "normal");
      d.text(p.t, cx, y);
      cx += d.getTextWidth(p.t) + gap;
    }
    y += lh;
  });
  d.setFont("helvetica", "normal");
  return y;
}

const ML = 30, W = 210, CW = W - ML * 2, FS = 11.5, LH = 6.4;

/** Encabezado (franja, logo, fecha), título, destinatario y pie del modelo Naranja X. */
function hojaNaranja(d: jsPDF, A: Assets, titulo: string, tituloGrande: boolean, destinatario: string, hoy: Date): number {
  d.addImage(A.franja, "PNG", 0, 0, W, 3.5);
  const lp = d.getImageProperties(A.logoNaranja);
  d.addImage(A.logoNaranja, "PNG", 12, 9, 40, (40 * lp.height) / lp.width);
  d.setTextColor(40, 40, 40);
  d.setFont("helvetica", "normal"); d.setFontSize(FS);
  d.text(fechaCorta(hoy), W - ML, 42, { align: "right" });
  let y = 56;
  if (tituloGrande) {
    d.setFont("helvetica", "bold"); d.setFontSize(19);
    d.text(titulo, ML, y); y += 11;
    d.setFontSize(FS);
  } else {
    d.text(titulo, ML, y); y += 10;
  }
  d.setFont("helvetica", tituloGrande ? "bold" : "normal");
  d.text(destinatario, ML, y); y += 10;
  d.setFont("helvetica", "normal");
  d.text("S________/________D", ML, y);
  // Pie gris
  const fy = 274;
  d.setFillColor(222, 222, 222); d.rect(0, fy, W, 297 - fy, "F");
  d.setFont("helvetica", "bold"); d.setFontSize(9); d.setTextColor(40, 40, 40);
  d.text(NARANJA.telefono, 70, fy + 12, { align: "center" });
  d.text("|", W / 2, fy + 12, { align: "center" });
  d.text(NARANJA.web, 140, fy + 12, { align: "center" });
  d.setFont("helvetica", "normal"); d.setFontSize(FS); d.setTextColor(40, 40, 40);
  return y + 14;
}

function firmaNaranja(d: jsPDF, A: Assets, y: number) {
  const fp = d.getImageProperties(A.firmaNaranja);
  const fH = 24, fW = (fH * fp.width) / fp.height;
  d.addImage(A.firmaNaranja, "PNG", ML + 6, y, fW, fH);
  y += fH + 6;
  d.setFont("helvetica", "normal"); d.setFontSize(FS);
  d.text(NARANJA.firmante, ML + 6, y);
  d.text(NARANJA.cargo, ML + 6, y + 6.5);
}

// ── Libre deuda ──────────────────────────────────────────────────────
export type Cancelado = { dni: string; tipo_doc: string | null; apellido: string | null; nombre: string | null; padron: string | null; fecha_pago: string | null };

function segsLibreDeuda(c: Cancelado): Seg[] {
  const nm = `${c.apellido ?? ""} ${c.nombre ?? ""}`.trim();
  const tipo = (c.tipo_doc || "DU").toUpperCase();
  const fecha = c.fecha_pago && c.fecha_pago !== "s/d" ? ` el día ${fechaDDMMAAAA(c.fecha_pago)}` : "";
  return [
    { t: "Por la presente, informamos que " },
    { t: `${nm} (${tipo} ${c.dni})`, b: true },
    { t: ` no registra saldo pendiente de pago ya que canceló la deuda que mantenía con Tarjeta Naranja S.A.U. en su totalidad${fecha}.` },
  ];
}

export const textoLibreDeuda = (c: Cancelado) => plano(segsLibreDeuda(c));

export async function pdfLibreDeuda(c: Cancelado) {
  const A = await loadAssets();
  const d = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  let y = hojaNaranja(d, A, "Libre deuda", false, "A quien corresponda", new Date());
  y = parrafo(d, segsLibreDeuda(c), ML, y, CW, LH) + 4;
  d.text("Se emite esta constancia para ser presentada ante quien corresponda.", ML, y); y += 10;
  d.text("Saludos.", ML, y); y += 30;
  firmaNaranja(d, A, y);
  d.save(`LibreDeuda_${c.apellido ?? ""}_${c.nombre ?? ""}.pdf`);
}

// ── Certificación de deuda ───────────────────────────────────────────
export type CertificacionData = { nombre: string; dni: string; importe: number; hoy: Date };
export const VIGENCIA_CERTIFICACION = 7;

export function textosCertificacion(c: CertificacionData) {
  return {
    p1: [
      { t: "Le informamos que la deuda que mantiene pendiente de pago al día de la fecha, " },
      { t: `${c.nombre} (DU ${c.dni})`, b: true },
      { t: " con Tarjeta Naranja S.A.U. asciende a la suma de pesos, " },
      { t: `${montoEnLetras(c.importe)} ($${fmtImporte(c.importe)})`, b: true },
      { t: " la que quedaría saldada con el pago en efectivo de dicho importe." },
    ] as Seg[],
    p2: "Este importe deberá ser abonado mediante depósito bancario en la cuenta corriente Nº 10396-9076-5 CBU:0070076420000010396951 a nombre de Tarjeta Naranja S.A. CUIT: 30685376349 del Banco Galicia y Buenos Aires S.A. Una vez que se efectúe la transferencia es necesario que presentes el comprobante al estudio jurídico que está gestionando su deuda.",
    p3: `Así mismo se informa que se mantendrá dicho importe para la cancelación total de la deuda por un plazo de ${VIGENCIA_CERTIFICACION} días de emitida la presente. Sin otro particular, hacemos propicia la oportunidad para saludarlos con la habitual cordialidad de nuestra empresa.`,
  };
}

export const textoCertificacion = (c: CertificacionData) => {
  const T = textosCertificacion(c);
  return [plano(T.p1), T.p2, T.p3];
};

export async function pdfCertificacion(c: CertificacionData) {
  const A = await loadAssets();
  const T = textosCertificacion(c);
  const d = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  let y = hojaNaranja(d, A, "Certificación de deuda", true, "Ante quien corresponda", c.hoy);
  y = parrafo(d, T.p1, ML, y, CW, LH) + 4;
  y = parrafo(d, [{ t: T.p2 }], ML, y, CW, LH) + 4;
  y = parrafo(d, [{ t: T.p3 }], ML, y, CW, LH) + 14;
  firmaNaranja(d, A, y);
  d.save(`CertificacionDeuda_${c.nombre}.pdf`);
}

// ── Discriminación de deuda ──────────────────────────────────────────
export const COEF = 1.1815;

export const fmtPesos = (n: number) => "$ " + n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Acepta "3.288.261,86", "3288261.86", "1,234,567.89", con o sin "$". */
export function parsearMonto(str: string): number {
  if (!str) return Number.NaN;
  let s = str.replace(/[$\s]/g, "").trim();
  const hasDot = s.includes("."), hasComma = s.includes(",");
  if (hasDot && hasComma) {
    s = s.lastIndexOf(".") > s.lastIndexOf(",") ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  } else if (hasComma) {
    const parts = s.split(",");
    s = parts.length === 2 && parts[1]!.length <= 2 ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if (hasDot && s.split(".").length > 2) {
    s = s.replace(/\./g, "");
  }
  return Number.parseFloat(s);
}

export type Discriminacion = { capital: number; intereses: number; honorarios: number; total: number; diff: number };

export function discriminar(total: number, capital: number): Discriminacion | string {
  if (!(total > 0) || !(capital > 0)) return "Completá ambos campos con valores válidos.";
  if (capital >= total) return "El capital no puede ser mayor o igual al total informado.";
  const capitalEIntereses = total / COEF;
  const intereses = capitalEIntereses - capital;
  if (intereses < 0) return "El capital ingresado supera el valor de capital + intereses. Revisá los datos.";
  const honorarios = total - capitalEIntereses;
  return { capital, intereses, honorarios, total, diff: Math.abs(capital + intereses + honorarios - total) };
}

export function textoWhatsapp(r: Discriminacion) {
  return `Estimado/a, le informamos la discriminación de su deuda:

📌 *Capital (resúmenes vencidos y por vencer):* ${fmtPesos(r.capital)}
📌 *Intereses:* ${fmtPesos(r.intereses)}
📌 *Honorarios:* ${fmtPesos(r.honorarios)}
─────────────────────
💰 *Total:* ${fmtPesos(r.total)}

Quedamos a su disposición para cualquier consulta.
*Mansilla Garzón & Asociados*`;
}

export function textoEmail(r: Discriminacion) {
  return `Estimado/a cliente:

Por medio de la presente, nos dirigimos a usted a fin de informarle la discriminación detallada del monto total de su deuda en gestión prejudicial:

─────────────────────────────────────────────
Capital (resúmenes vencidos y por vencer):
   ${fmtPesos(r.capital)}

Intereses:
   ${fmtPesos(r.intereses)}

Honorarios:
   ${fmtPesos(r.honorarios)}
─────────────────────────────────────────────
TOTAL:
   ${fmtPesos(r.total)}

Le recordamos que el presente detalle corresponde a la liquidación actualizada de la deuda a la fecha. Ante cualquier consulta o a los efectos de regularizar su situación, puede comunicarse con nuestro estudio.

Sin otro particular, saludamos a usted atentamente.

Mansilla Garzón & Asociados
Estudio Jurídico`;
}
