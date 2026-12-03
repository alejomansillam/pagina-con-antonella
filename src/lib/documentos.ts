// Documentos oficiales: Libre de deuda (Naranja X), Constancia de deuda y Discriminación.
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

export function numALetras(n: number): string {
  if (n === 0) return "cero";
  if (n < 0) return "menos " + numALetras(-n);
  const u = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciseis", "diecisiete", "dieciocho", "diecinueve"];
  const d = ["", "", "veinte", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
  const c = ["", "cien", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
  if (n < 20) return u[n]!;
  if (n < 100) {
    const r = n % 10;
    return r === 0 ? d[Math.floor(n / 10)]! : `${d[Math.floor(n / 10)]} y ${u[r]}`;
  }
  if (n === 100) return "cien";
  if (n < 1000) {
    const r = n % 100;
    const base = c[Math.floor(n / 100)]!;
    return r === 0 ? base : `${base} ${numALetras(r)}`;
  }
  if (n < 2000) {
    const r = n % 1000;
    return r === 0 ? "mil" : `mil ${numALetras(r)}`;
  }
  if (n < 1000000) {
    const r = n % 1000;
    return `${numALetras(Math.floor(n / 1000))} mil${r === 0 ? "" : " " + numALetras(r)}`;
  }
  if (n < 2000000) {
    const r = n % 1000000;
    return `un millon${r === 0 ? "" : " " + numALetras(r)}`;
  }
  if (n < 1000000000) {
    const r = n % 1000000;
    return `${numALetras(Math.floor(n / 1000000))} millones${r === 0 ? "" : " " + numALetras(r)}`;
  }
  return n.toString();
}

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

// ── Libre de deuda (modelo Naranja X) ────────────────────────────────
export type Cancelado = { dni: string; tipo_doc: string | null; apellido: string | null; nombre: string | null; padron: string | null; fecha_pago: string | null };

const NARANJA = { firmante: "Alejandro Lazzuri", cargo: "Gerente de Mora", telefono: "0810-333-6272", web: "www.naranjax.com", ciudad: "Cordoba" };

export function textoLibreDeuda(c: Cancelado) {
  const nm = `${c.apellido ?? ""} ${c.nombre ?? ""}`.trim();
  const dr = `${(c.tipo_doc ?? "").toUpperCase()} ${c.dni}`.trim();
  const ft = c.fecha_pago && c.fecha_pago !== "s/d" ? ` el dia ${c.fecha_pago}` : "";
  return `Por medio de la presente informamos que (${dr}) ${nm} pago la totalidad de su deuda con Tarjeta Naranja S.A.U.${ft}.`;
}

export async function pdfLibreDeuda(c: Cancelado) {
  const A = await loadAssets();
  const d = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const W = 210, ml = 20, mr = 20, cw = W - ml - mr;
  d.addImage(A.franja, "PNG", 0, 0, W, 3.5);
  let y = 8;
  d.addImage(A.logoNaranja, "PNG", ml, y, 48, 12);
  y = 26;
  const hoy = new Date().toLocaleDateString("es-AR", { day: "2-digit", month: "long", year: "numeric" });
  d.setFont("helvetica", "normal"); d.setFontSize(10); d.setTextColor(80, 80, 80);
  d.text(`${NARANJA.ciudad}, ${hoy}`, W - mr, y, { align: "right" }); y += 12;
  d.setFont("helvetica", "bold"); d.setFontSize(22); d.setTextColor(30, 30, 30);
  d.text("Libre deuda", ml, y); y += 10;
  d.setFont("helvetica", "normal"); d.setFontSize(11);
  d.text("A quien corresponda", ml, y); y += 6;
  d.text("S________/________D", ml, y); y += 12;
  const ls = d.splitTextToSize(textoLibreDeuda(c), cw) as string[];
  d.text(ls, ml, y); y += ls.length * 6 + 6;
  d.text("Enviamos esta constancia para ser presentada ante quien corresponda.", ml, y); y += 6;
  d.text("Saludos.", ml, y); y += 20;
  const fW = 38, fH = 18, fX = W - mr - fW;
  d.addImage(A.firmaNaranja, "PNG", fX, y, fW, fH); y += fH + 2;
  const fC = fX + fW / 2;
  d.setFontSize(10); d.setFont("helvetica", "normal");
  d.text(NARANJA.firmante, fC, y, { align: "center" }); y += 5;
  d.setFont("helvetica", "bold");
  d.text(NARANJA.cargo, fC, y, { align: "center" });
  const fy = 285;
  d.setFillColor(232, 232, 232); d.rect(0, fy, W, 10, "F");
  d.setFont("helvetica", "normal"); d.setFontSize(9); d.setTextColor(80, 80, 80);
  d.text(`${NARANJA.telefono}    |    ${NARANJA.web}`, W / 2, fy + 6, { align: "center" });
  d.save(`LibreDeuda_${c.apellido ?? ""}_${c.nombre ?? ""}.pdf`);
}

// ── Constancia de deuda (Dr. Gonzalo Mansilla Garzón) ────────────────
export type ConstanciaData = { nombre: string; dni: string; total: number; cancelatorio: number; hoy: Date; plazo: Date };

export function textosConstancia(c: ConstanciaData) {
  const totalL = `PESOS ${numALetras(c.total).toUpperCase()}`;
  const canL = `PESOS ${numALetras(c.cancelatorio).toUpperCase()}`;
  const totalF = c.total.toLocaleString("es-AR");
  const canF = c.cancelatorio.toLocaleString("es-AR");
  const dia = c.hoy.getDate();
  return {
    p1: `Por la presente, se deja constancia que el Sr. ${c.nombre} DNI N° ${c.dni} adeuda a NARANJA X (S.A.U), en concepto de capital, intereses, gastos y honorarios, la suma de ${totalL} ($${totalF}) derivada de los consumos generados con Tarjeta Naranja, como asi tambien Tarjeta Naranja VISA, Tarjeta Naranja MASTERCARD y/o Tarjeta Naranja American Express, financiadas por cuenta y orden de Banco Galicia y Buenos Aires S.A.`,
    p2: `Que a los fines de otorgar la posibilidad de cancelar la referida deuda en un unico pago de ${canL} ($${canF}) NARANJA X (S.A.U) extiende el plazo de gestion extrajudicial y morigera sus pretensiones solo para el caso de que la misma sea cancelada en un solo pago antes del ${fechaLarga(c.plazo)}.`,
    p3: "Usted debera abonar directamente por transferencia bancaria a la siguiente cuenta, recordando que, una vez hecho el pago, debera enviarnos foto o captura de pantalla del comprobante definitivo completo para poder imputarlo a su cuenta personal.",
    p4: `Se expide el presente en la ciudad de Cordoba, ${dia === 1 ? "al 1 dia" : `a los ${dia} dias`} del mes de ${MESES[c.hoy.getMonth()]} de ${c.hoy.getFullYear()}, para ser presentado por ante quien corresponda. -`,
    bank: [["TITULAR:", "Tarjeta Naranja S.A."], ["BANCO:", "Galicia"], ["CUIT:", "  30 68537634 9"], ["CBU:", "  0070076420000010396951"]] as const,
  };
}

export async function pdfConstancia(c: ConstanciaData) {
  const A = await loadAssets();
  const T = textosConstancia(c);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const W = 210, ml = 22, mr = 22, cw = W - ml - mr;
  const NAVY = [59, 68, 116] as const;
  const FOOTER_LINE = 262, TOP = 58, LIMIT = FOOTER_LINE - 6, SIG_H = 10 + 29 + 3 + 5 + 5;
  const PRESETS = [{ fs: 11, lh: 6.5, gap: 8, bk: 7 }, { fs: 10.5, lh: 6, gap: 6, bk: 6.2 }, { fs: 10, lh: 5.4, gap: 5, bk: 5.6 }];

  // Simula (draw=false) o dibuja (draw=true); devuelve la cantidad de páginas.
  const run = (P: (typeof PRESETS)[number], draw: boolean) => {
    let pages = 1, y = TOP;
    const frame = () => {
      doc.addImage(A.logoMG, "JPEG", W - mr - 36, 10, 36, 36);
      doc.setDrawColor(NAVY[0], NAVY[1], NAVY[2]); doc.setLineWidth(0.8);
      doc.line(ml, 50, W - mr, 50);
      doc.line(ml, FOOTER_LINE, W - mr, FOOTER_LINE);
      doc.setFont("helvetica", "italic"); doc.setFontSize(9); doc.setTextColor(80, 80, 80);
      doc.text("Duarte Quiros 670 3º Piso Oficinas 5 y 6  -  Cordoba", W / 2, FOOTER_LINE + 5, { align: "center" });
      doc.text("Telefono: 0351 - 4242424 / 4239257   E-mail: mansilla@mansillayasoc.com.ar", W / 2, FOOTER_LINE + 10, { align: "center" });
    };
    const newPage = () => { pages++; y = TOP; if (draw) { doc.addPage(); frame(); } };
    const setBody = () => { doc.setFont("helvetica", "normal"); doc.setFontSize(P.fs); doc.setTextColor(20, 20, 20); };
    const linesOf = (t: string) => { setBody(); return doc.splitTextToSize(t, cw) as string[]; };
    const para = (t: string) => {
      const L = linesOf(t), h = L.length * P.lh;
      if (y + h > LIMIT) newPage();
      if (draw) {
        setBody();
        L.forEach((line, i) => {
          const yy = y + i * P.lh, last = i === L.length - 1, w = line.trim().split(" ");
          if (last || w.length <= 1) { doc.text(line, ml, yy); return; }
          const tw = doc.getTextWidth(w.join("")), gap = (cw - tw) / (w.length - 1);
          let cx = ml;
          w.forEach((s) => { doc.text(s, cx, yy); cx += doc.getTextWidth(s) + gap; });
        });
      }
      y += h + P.gap;
    };
    if (draw) frame();
    para(T.p1); para(T.p2); para(T.p3);
    const bh = T.bank.length * P.bk;
    if (y + bh > LIMIT) newPage();
    if (draw) {
      setBody();
      let by = y;
      T.bank.forEach(([k, v]) => {
        const lw = doc.getTextWidth(k);
        doc.text(k, ml, by);
        doc.setDrawColor(20, 20, 20); doc.setLineWidth(0.25);
        doc.line(ml, by + 0.9, ml + lw, by + 0.9);
        doc.text(v, ml + lw, by); by += P.bk;
      });
    }
    y += bh + P.gap - 2;
    const h4 = linesOf(T.p4).length * P.lh;
    if (y + h4 + SIG_H > LIMIT) newPage();
    para(T.p4);
    if (draw) {
      const fy = y - P.gap + 10, fW = 44, fH = 29;
      doc.addImage(A.firmaMG, "PNG", (W - fW) / 2, fy, fW, fH);
      doc.setFont("helvetica", "normal"); doc.setFontSize(10.5); doc.setTextColor(20, 20, 20);
      doc.text("Dr. Gonzalo Mansilla Garzon", W / 2, fy + fH + 3, { align: "center" });
      doc.text("DNI 21.396.555 por TARJETA NARANJA", W / 2, fy + fH + 8, { align: "center" });
    }
    return pages;
  };

  const chosen = PRESETS.find((P) => run(P, false) === 1) ?? PRESETS[0]!;
  run(chosen, true);
  doc.save(`ConstanciaDeuda_${c.nombre}.pdf`);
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
