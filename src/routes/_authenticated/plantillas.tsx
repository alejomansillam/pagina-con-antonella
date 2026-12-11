import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Copy, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { canEdit, myRolesQuery } from "@/lib/roles";
import { contentQuery, saveContent } from "@/lib/editable-content";

import { Button } from "@/components/ui/button";
import { ChattigoResponses } from "@/components/chattigo-responses";
import { BankAccounts } from "@/components/bank-accounts";
import { Kbd, ShortcutsGuide } from "@/components/shortcuts-guide";

export const Route = createFileRoute("/_authenticated/plantillas")({
  head: () => ({
    meta: [
      { title: "Plantillero de gestión diaria — Mansilla Garzón & Asoc." },
      { name: "description", content: "Modelos de mensajes para Chattigo, WhatsApp y notas de Gestión de Mora, listos para copiar." },
      { property: "og:title", content: "Plantillero de gestión diaria" },
      { property: "og:description", content: "Mensajes listos para copiar y pegar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Plantillas,
});

const CBU = "0070076420000010396951";

// Protocolo de tono de voz Naranja X (mora tardía): identificación inicial, trato de vos,
// sin DNI ni apellido, 1–2 opciones con plazo, urgencia sin amenaza y cierre con los
// días, horarios y canales del ESTUDIO (no los de Naranja X).
const ID = "Hola [NOMBRE], soy [GESTOR] del Estudio Mansilla Garzón & Asoc. y te escribo en representación de Naranja X.";

const CIERRE =
  "\n\nTe atendemos de lunes a viernes de 9 a 19 h y los sábados de 9 a 13 h." +
  "\n📲 WhatsApp: https://wa.me/5493517685032" +
  "\n📞 (0351) 424-2424 / 517-6885 / 530-2118" +
  "\nPodés verificar nuestro estudio en www.mansillayasoc.com.ar";

const PAGO =
  "El pago se hace *únicamente por transferencia*:\nCBU: " + CBU + "\nTitular: TARJETA NARANJA S.A.\nBanco: Galicia\n\n" +
  "Puede transferir otra persona, siempre que su cuenta no registre ni haya registrado saldos con Naranja X. " +
  "Para imputar el pago, mandanos por este medio la foto del comprobante y el número de DNI del titular de la cuenta que transfiere (sin puntos ni espacios). No hace falta foto del DNI.\n\n" +
  "*Medios NO habilitados:* Rapipago, Pago Fácil con DNI, Pago Mis Cuentas y pagos con tarjeta. Los pagos por estos medios no pueden imputarse al acuerdo.";

const T = [
  { g: "Primer contacto", t: "Presentación y sondeo", x: ID + "\n\nTu cuenta tiene un saldo pendiente y queremos ayudarte a regularizarla con una opción que se adapte a tus posibilidades. ¿Qué monto por mes podrías abonar y en qué fecha podrías hacer el primer pago?" + CIERRE },
  { g: "Primer contacto", t: "Definición en el día", x: ID + "\n\nLas condiciones que te ofrecimos están vigentes hasta hoy. Si nos confirmás el plan elegido y la fecha de pago, lo dejamos registrado y mantenés el beneficio." + CIERRE },
  { g: "Acuerdo y pago", t: "Formalización del acuerdo", x: "[NOMBRE], te confirmamos el acuerdo para regularizar tu cuenta Naranja X:\n*[N° CUOTAS] cuotas fijas de $[MONTO], con vencimiento el día [DÍA] de cada mes a partir de [MES].*\n\n" + PAGO + CIERRE },
  { g: "Acuerdo y pago", t: "Datos bancarios", x: "Podés pagar por transferencia al CBU " + CBU + " a nombre de *TARJETA NARANJA S.A.* (Banco Galicia), desde cualquier app bancaria, homebanking o billetera virtual. Cuando lo hagas, mandanos la foto del comprobante." + CIERRE },
  { g: "Seguimiento", t: "Recordatorio anticipado (5 días)", x: ID + "\n\nTe recordamos que el [FECHA] vence la cuota de $[MONTO] de tu acuerdo. Pagando en fecha mantenés todos los beneficios del plan. Si tenés alguna duda, escribinos." + CIERRE },
  { g: "Seguimiento", t: "Día del vencimiento", x: ID + "\n\nHoy vence la cuota de $[MONTO] de tu acuerdo. Cuando hagas la transferencia, mandanos la foto del comprobante así la imputamos. ¡Gracias!" + CIERRE },
  { g: "Seguimiento", t: "Reclamo de comprobante", x: ID + "\n\nTodavía no recibimos el comprobante de la cuota que vencía hoy. Si ya pagaste, mandanos la foto así la imputamos y tu acuerdo queda al día. Si tuviste algún inconveniente, contanos y vemos cómo seguir." + CIERRE },
  { g: "Atraso", t: "Incumplimiento temprano (24 hs)", x: ID + "\n\nNo registramos el pago de la cuota acordada. Para mantener tu acuerdo y sus beneficios, necesitamos que lo regularices dentro de las próximas 24 h hábiles. Si tuviste un inconveniente, contanos y buscamos la forma de resolverlo." + CIERRE },
  { g: "Atraso", t: "Pago con interés por atraso", x: "Como pasaron algunos días desde el vencimiento, la cuota tiene un interés por atraso. Antes de transferir, consultanos el monto actualizado así la abonás correcta y queda imputada." + CIERRE },
  { g: "Prejudicial", t: "Aviso final del acuerdo", x: ID + "\n\nTu acuerdo tiene pendiente la cuota de $[MONTO] y hoy es el último día para regularizarla y mantenerlo vigente. Tenés dos opciones:\n1) Abonar hoy la cuota de $[MONTO].\n2) Si hoy no podés, contanos qué monto podés pagar y en qué fecha, así lo evaluamos.\nSi no tenemos novedades, el acuerdo pierde vigencia junto con sus beneficios." + CIERRE },
  { g: "Prejudicial", t: "Baja del acuerdo", x: ID + "\n\nComo no se registraron los pagos pactados, el acuerdo quedó sin efecto y se perdieron los beneficios que incluía. Tu cuenta sigue con un saldo pendiente de $[MONTO] y todavía podés regularizarla. Contanos cuánto podrías pagar y en qué fecha, y revisamos juntos una nueva propuesta." + CIERRE },
  { g: "Contado", t: "Propuesta de cancelación", x: ID + "\n\nNaranja X habilitó para tu cuenta la posibilidad de cancelar el saldo en un único pago de $[MONTO], con descuento sobre los intereses y bonificación sobre el capital. La propuesta está disponible hasta el [FECHA]. Si te interesa, confirmanos antes de transferir así aplicamos el descuento." + CIERRE },
  { g: "Soporte", t: "Comprobante recibido", x: "¡Gracias, [NOMBRE]! Recibimos tu comprobante. Vamos a verificar la acreditación y te confirmamos por este medio." + CIERRE },
  { g: "Nota GM", t: "Nota de acuerdo en GM", x: "Propue: acuerdo [N° CUOTAS] x $[MONTO], vto día [DÍA] desde [MES]. Entrega inicial $[MONTO] el [FECHA]. Enviado CBU y condiciones por Chattigo. Seguimiento día -5." },
  { g: "Primer contacto", t: "Primera vuelta", x: ID + "\n\nTu cuenta tiene un saldo pendiente desde [MES ÚLTIMO PAGO] y fue asignada a nuestro estudio el [FECHA INGRESO] para ayudarte a regularizarla.\n\nHoy tenés estas opciones, con descuento habilitado por Naranja X:\n*1) Un único pago de $[MONTO CONTADO]* (saldo total: $[MONTO])\n*2) Hasta 3 cuotas de $[MONTO CUOTA]*\n\nLas condiciones están vigentes hasta el [FECHA]. Si ninguna se ajusta a tus posibilidades, contanos cuánto podrías pagar y lo evaluamos. ¿Con cuál querés avanzar?" + CIERRE },
  { g: "Negociación", t: "Pide más cuotas", x: ID + "\n\nIntentamos comunicarnos con vos por el saldo pendiente de tu cuenta. En esta etapa las opciones de financiación son más acotadas, porque Naranja X busca resolver la situación en el menor plazo posible. Contanos cuánto podrías abonar ahora y armamos una propuesta acorde a tu saldo." + CIERRE },
  { g: "Negociación", t: "Sin trabajo (compromiso)", x: "Entendemos que estás pasando un momento difícil y queremos ayudarte. Aunque hoy no tengas trabajo, es importante dejar un acuerdo armado para que tu situación no se complique más adelante. Contanos qué monto podrías abonar por mes, aunque sea menor, y desde qué fecha, así lo evaluamos." + CIERRE },
  { g: "Negociación", t: "Sin trabajo (plazo)", x: "Entendemos tu situación. Este es un buen momento para resolverlo: la etapa de gestión con nuestro estudio tiene un plazo limitado y hoy todavía podemos ofrecerte alternativas. Necesitamos que nos indiques un monto, aunque sea mínimo, y una fecha de pago, así armamos tu propuesta antes del [FECHA]." + CIERRE },
  { g: "Negociación", t: "Monto insuficiente", x: "Gracias por tu propuesta. Con un saldo de $[MONTO], ese importe no alcanza para que Naranja X apruebe el acuerdo. Te proponemos esta alternativa:\n*[N° CUOTAS] cuotas de $[MONTO CUOTA], por un total de $[MONTO TOTAL], con descuento de intereses incluido.*\nEstá disponible si abonás la primera cuota hasta el *[FECHA]*. ¿Te sirve? Si no, contanos cuánto más podrías sumar y lo revisamos." + CIERRE },
  { g: "Negociación", t: "Pide abonar otro mes (seña)", x: "Entendemos que te queda mejor empezar el mes que viene. Para pedir la prórroga y mantener tu cuenta en esta etapa, necesitamos registrar tu compromiso con un anticipo a modo de seña. ¿Cuánto podrías abonar en estos días? Con ese dato armamos la propuesta." + CIERRE },
  { g: "Acuerdo y pago", t: "Acepta acuerdo", x: "¡Excelente, [NOMBRE]! En breve te enviamos el acuerdo con los datos bancarios.\nEl pago se hace por transferencia a una cuenta a nombre de *TARJETA NARANJA SA*, así podés verificar que el dinero ingresa directamente a la entidad. Podés pagar desde cualquier app bancaria, homebanking o billetera virtual.\nEs importante que pagues cada cuota en la fecha acordada: así mantenés el acuerdo y sus beneficios.\nLeé el acuerdo con atención: ahí están todos los datos y los medios de pago que NO están habilitados, para que no pierdas lo que abones." + CIERRE },
  { g: "Acuerdo y pago", t: "Acuerdo con anticipo", x: "[NOMBRE], te recordamos lo acordado:\n*[N° CUOTAS] cuotas de $[MONTO] con vencimiento el día [DÍA] de cada mes a partir de [MES], con un anticipo previo de $[ANTICIPO] el día [FECHA ANTICIPO], que se descuenta de tu primera cuota.*\n\n" + PAGO + CIERRE },
];

const ACUERDO_OFICIAL = `Hola [NOMBRE], te enviamos el acuerdo para regularizar tu cuenta Naranja X:

[X] cuotas de $[X], con vencimiento el día [X] de cada mes, a partir de [X].

MEDIO DE PAGO: Transferencia a cuenta Naranja X

CBU: ${CBU}

Titular: Tarjeta Naranja S.A.

Banco: Galicia

IMPORTANTE: Puede transferir otra persona, siempre que su cuenta no registre ni haya registrado saldos con Naranja X.

Para imputar el pago, mandanos por este medio la foto del comprobante y el número de DNI del titular de la cuenta que transfiere (sin puntos ni espacios). No hace falta foto del DNI.

MEDIOS NO HABILITADOS: Rapipago, Pago Mis Cuentas, Pago Fácil con DNI y pagos con tarjeta. Los pagos por estos medios, o hechos de otra forma, no pueden imputarse al acuerdo.

Pagando cada cuota en fecha mantenés el acuerdo y sus beneficios.

Te atendemos de lunes a viernes de 9 a 19 h y los sábados de 9 a 13 h.
📲 WhatsApp: https://wa.me/5493517685032
📞 (0351) 424-2424 / 517-6885 / 530-2118
Podés verificar nuestro estudio en www.mansillayasoc.com.ar`;


function AcuerdoOficial() {
  const copy = () => { navigator.clipboard.writeText(ACUERDO_OFICIAL); toast.success("Texto del acuerdo copiado al portapapeles"); };
  return (
    <section className="rounded-2xl border-2 border-primary/40 bg-primary/5 p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Módulo · Acuerdo Oficial de Pago</p>
          <h2 className="mt-1 font-display text-xl">Acuerdo Oficial de Pago</h2>
          <p className="mt-1 text-sm text-muted-foreground">Texto oficial, adaptado al protocolo de tono Naranja X. Reemplazá lo que está entre corchetes antes de enviarlo.</p>
        </div>
        <Button size="lg" onClick={copy}>
          <Copy className="size-4" /> Copiar texto
        </Button>
      </div>
      <pre
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " " || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c")) { e.preventDefault(); copy(); }
        }}
        className="mt-4 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border bg-card p-4 font-sans text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {ACUERDO_OFICIAL}
      </pre>
    </section>
  );
}

const CONSTANCIA_TIPIFICACION = `Próxima gestión: Gestión Especial
Situación: Constancia de Deuda
Fecha vencida: colocar siempre una fecha previa al vencimiento.`;

function ConstanciasDeuda() {
  const copy = () => { navigator.clipboard.writeText(CONSTANCIA_TIPIFICACION); toast.success("Tipificación copiada al portapapeles"); };
  return (
    <section className="rounded-2xl border-2 border-primary/40 bg-primary/5 p-6 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Módulo · Proceso</p>
      <h2 className="mt-1 font-display text-xl">Constancias de Deuda — Protocolo operativo</h2>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <h3 className="text-sm font-semibold">1. Carga obligatoria</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-muted-foreground">
            <li>Todas las constancias y planes (con o sin entrega) deben estar cargados como <strong className="text-foreground">acuerdo en la página de Abogados Naranja X</strong>, al igual que en <strong className="text-foreground">Gestión de Mora → Económicos</strong>.</li>
            <li>Generar el plan de pago con el <strong className="text-foreground">monto informado</strong> y la <strong className="text-foreground">fecha límite de pago</strong>.</li>
          </ul>
        </div>
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
          <h3 className="text-sm font-semibold">2. Indicaciones clave con el cliente <span className="text-amber-600 dark:text-amber-400">(muy importante)</span></h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-muted-foreground">
            <li><strong className="text-foreground">Fecha de consulta:</strong> solicitar al cliente que indique la fecha exacta en la que realizará la consulta en el banco.</li>
            <li><strong className="text-foreground">Vencimiento del plan:</strong> explicar de forma muy clara la fecha de vencimiento del plan.</li>
            <li><strong className="text-foreground">Demora bancaria:</strong> informar que la consulta/actualización en el banco puede demorar habitualmente algunos días.</li>
          </ul>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold">3. Tipificación en Gestión de Mora (GM)</h3>
            <Button size="sm" variant="outline" onClick={copy}><Copy className="size-3.5" /> Copiar</Button>
          </div>
          <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-muted-foreground">{CONSTANCIA_TIPIFICACION}</pre>
        </div>
      </div>
    </section>
  );
}

type Tpl = { g: string; t: string; x: string };
// v2: versión adaptada al protocolo de tono Naranja X (11/12/2026). Cambiar la clave deja sin efecto ediciones previas.
const TPL_KEY = "plantillas-diarias-v2";

function TemplatesEditor({ items, onClose }: { items: Tpl[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [d, setD] = useState<Tpl[]>(() => items.map((i) => ({ ...i })));
  const upd = (i: number, p: Partial<Tpl>) => setD((x) => x.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const save = async () => {
    const clean = d.filter((t) => t.t.trim() && t.x.trim()).map((t) => ({ g: t.g.trim() || "General", t: t.t.trim(), x: t.x }));
    if (new Set(clean.map((t) => t.t)).size !== clean.length) { toast.error("Hay dos plantillas con el mismo título"); return; }
    try {
      await saveContent(TPL_KEY, "Plantillas diarias", clean);
      toast.success("Plantillas guardadas");
      qc.invalidateQueries({ queryKey: ["editable_content", TPL_KEY] });
      onClose();
    } catch { toast.error("No se pudo guardar"); }
  };
  return (
    <section className="surface space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl">Editar plantillas</h2>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setD((x) => [{ g: "General", t: "", x: "" }, ...x])}><Plus className="size-4" /> Nueva plantilla</Button>
          <Button size="sm" onClick={save}>Guardar cambios</Button>
          <Button size="sm" variant="ghost" onClick={onClose}>Cancelar</Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">Usá corchetes para las variables, por ejemplo [NOMBRE], [DNI], [MONTO] o [FECHA].</p>
      {d.map((t, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-border bg-card p-3">
          <div className="grid gap-2 sm:grid-cols-[12rem_1fr_auto]">
            <input aria-label="Grupo" value={t.g} onChange={(e) => upd(i, { g: e.target.value })} placeholder="Grupo" list="tpl-groups" className="rounded-md border border-input bg-background px-2 py-1.5 text-sm" />
            <input aria-label="Título" value={t.t} onChange={(e) => upd(i, { t: e.target.value })} placeholder="Título" className="rounded-md border border-input bg-background px-2 py-1.5 text-sm" />
            <Button size="icon" variant="ghost" aria-label="Borrar plantilla" onClick={() => confirm("¿Borrar esta plantilla?") && setD((x) => x.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
          </div>
          <textarea aria-label="Mensaje" value={t.x} onChange={(e) => upd(i, { x: e.target.value })} rows={5} className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm" />
        </div>
      ))}
      <datalist id="tpl-groups">{Array.from(new Set(d.map((t) => t.g))).map((g) => <option key={g} value={g} />)}</datalist>
    </section>
  );
}

function Plantillas() {
  const [q, setQ] = useState("");
  const [g, setG] = useState("Todas");
  const [tab, setTab] = useState<"diarias" | "chattigo">("diarias");
  const [editing, setEditing] = useState(false);
  const { data: roles = [] } = useQuery(myRolesQuery);
  const { data: saved } = useQuery(contentQuery<Tpl[]>(TPL_KEY));
  const all: Tpl[] = saved?.length ? saved : T;
  const groups = ["Todas", ...Array.from(new Set(all.map((x) => x.g)))];
  const list = useMemo(
    () => all.filter((x) => (g === "Todas" || x.g === g) && (x.t + x.x).toLowerCase().includes(q.toLowerCase())),
    [q, g, all],
  );
  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl">Plantillero de gestión diaria</h1>
        <p className="mt-2 text-muted-foreground">Reemplazá lo que está entre corchetes antes de enviar. Nunca modifiques montos ni condiciones pactadas.</p>
      </header>
      <div className="inline-flex rounded-full border border-border bg-secondary/60 p-1">
        {([["diarias", "Plantillas diarias"], ["chattigo", "Campañas Chattigo"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{l}</button>
        ))}
      </div>
      <ShortcutsGuide />
      <BankAccounts />
      {tab === "chattigo" ? <ChattigoResponses /> : <>
      <AcuerdoOficial />
      <ConstanciasDeuda />
      {canEdit(roles) && !editing && (
        <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="size-4" /> Editar plantillas</Button>
      )}
      {editing && <TemplatesEditor items={all} onClose={() => setEditing(false)} />}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar plantilla…" className="w-full rounded-lg border border-input bg-card py-2.5 pl-9 pr-3" />
      </div>
      <div className="flex flex-wrap gap-2">
        {groups.map((x) => (
          <button key={x} onClick={() => setG(x)} className={`rounded-full px-3 py-1 text-sm ${g === x ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{x}</button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((x) => {
          const doCopy = () => { navigator.clipboard.writeText(x.x); toast.success("Mensaje copiado al portapapeles"); };
          return (
          <article
            key={x.t}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " " || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c")) { e.preventDefault(); doCopy(); }
            }}
            className="flex flex-col rounded-xl border border-border bg-card p-5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <p className="text-xs uppercase tracking-wider text-muted-foreground">{x.g}</p>
            <h2 className="mt-1 font-medium">{x.t}</h2>
            <p className="mt-2 flex-1 whitespace-pre-line text-sm text-muted-foreground">{x.x}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={doCopy}>
                <Copy className="size-4" /> Copiar mensaje
              </Button>
              <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
                o seleccioná y <Kbd>Enter</Kbd> / <Kbd>Ctrl</Kbd>+<Kbd>C</Kbd>
              </span>
            </div>
          </article>
          );
        })}
      </div>
      </>}
    </div>
  );
}
