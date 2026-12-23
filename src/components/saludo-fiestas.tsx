import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { canEdit, myRolesQuery } from "@/lib/roles";

// Saludo de fiestas para todo el equipo, al entrar al portal.
// Navidad: 23 al 26/12 (foco 24–25). Año Nuevo: 29/12 al 2/1 (foco 30, 31 y 1.º).
// Se muestra una vez por día y por usuario en cada PC; se vuelve a ver con el botón de Inicio.
// Admin/senior pueden previsualizarlo cuando quieran con ?saludo=navidad o ?saludo=anonuevo.

export type Fiesta = "navidad" | "anonuevo";

const EVENTO = "mg-abrir-saludo";
const CERRADO = "mg-saludo-cerrado";
/** Marca de «ya lo cerré hoy» (por fiesta y día, en esta PC). */
const claveCerrado = (f: Fiesta, hoy: string) => `mg-saludo-cerrado-${f}-${hoy}`;

const hoyCba = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(new Date());

/** Qué saludo corresponde a una fecha (AAAA-MM-DD) y si es día de foco. */
export function fiestaDe(fecha: string): { fiesta: Fiesta; foco: boolean } | null {
  const md = fecha.slice(5);
  if (md >= "12-23" && md <= "12-26") return { fiesta: "navidad", foco: md === "12-24" || md === "12-25" };
  if (md >= "12-29" || md <= "01-02") return { fiesta: "anonuevo", foco: md === "12-30" || md === "12-31" || md === "01-01" };
  return null;
}

const TEXTO: Record<Fiesta, { eyebrow: (y: number) => string; titulo: string; mensaje: string; emojis: string[]; colores: string[]; boton: string }> = {
  navidad: {
    eyebrow: (y) => `Navidad ${y}`,
    titulo: "¡Feliz Navidad, equipo!",
    mensaje:
      "Gracias por el compromiso, el compañerismo y cada día compartido. Que estas fiestas traigan paz, descanso y lindos momentos con los suyos.",
    emojis: ["🎄", "🎅", "✨", "⭐", "🎁", "❄️"],
    colores: ["#C0392B", "#1E8449", "#D4AF37", "#FFFFFF", "#2B3E5C"],
    boton: "Ver saludo de Navidad",
  },
  anonuevo: {
    eyebrow: (y) => `Año Nuevo ${y}`,
    titulo: "¡Feliz Año Nuevo para todo el equipo!",
    mensaje:
      "Que el año que empieza nos encuentre con salud, alegría, nuevos logros y el mismo buen equipo de siempre.",
    emojis: ["🥂", "🎆", "🍾", "✨", "🎇", "🎉"],
    colores: ["#D4AF37", "#F5E6A8", "#C0C0C0", "#2B3E5C", "#FFFFFF"],
    boton: "Ver saludo de Año Nuevo",
  },
};

const sinMovimiento = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const leer = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const guardar = (k: string) => {
  try {
    localStorage.setItem(k, "1");
  } catch {
    /* sin almacenamiento: se vuelve a mostrar, no pasa nada */
  }
};

/** Confeti liviano con los colores de la fiesta. En Año Nuevo, además, unos «fuegos» desde abajo. */
async function festejo(fiesta: Fiesta, foco: boolean) {
  if (sinMovimiento()) return;
  const confetti = (await import("canvas-confetti")).default;
  const base = { colors: TEXTO[fiesta].colores, disableForReducedMotion: true, zIndex: 60 };
  if (fiesta === "navidad") {
    // Lluvia suave desde arriba, como nieve con brillo
    const fin = Date.now() + (foco ? 2600 : 1600);
    const caer = () => {
      confetti({ ...base, particleCount: 3, startVelocity: 0, ticks: 260, gravity: 0.5, spread: 180, scalar: 0.9, origin: { x: Math.random(), y: -0.05 } });
      if (Date.now() < fin) requestAnimationFrame(caer);
    };
    caer();
  } else {
    const fuegos = foco ? 5 : 3;
    for (let i = 0; i < fuegos; i++) {
      window.setTimeout(() => {
        confetti({ ...base, particleCount: 70, spread: 360, startVelocity: 28, ticks: 90, gravity: 0.7, scalar: 0.9, origin: { x: 0.15 + Math.random() * 0.7, y: 0.25 + Math.random() * 0.3 } });
      }, i * 450);
    }
  }
}

/**
 * Papá Noel volando de lado a lado por toda la pantalla, con estela de nieve.
 * Capa fija con pointer-events: none: no tapa clics ni botones y se borra sola.
 */
export function vueloPapaNoel() {
  if (typeof window === "undefined" || sinMovimiento()) return;
  if (!document.getElementById("mg-vuelo-estilo")) {
    const st = document.createElement("style");
    st.id = "mg-vuelo-estilo";
    st.textContent = `
@keyframes mg-vuelo { 0% { transform: translate3d(-260px, 0, 0); } 25% { transform: translate3d(25vw, -18px, 0); }
  50% { transform: translate3d(50vw, 6px, 0); } 75% { transform: translate3d(75vw, -14px, 0); } 100% { transform: translate3d(calc(100vw + 60px), 0, 0); } }
@keyframes mg-vuelo-copo { 0% { opacity: .9; transform: translateY(0); } 100% { opacity: 0; transform: translateY(26px); } }
.mg-vuelo { position: absolute; top: 16vh; left: 0; display: flex; align-items: center; gap: 6px; font-size: 44px;
  animation: mg-vuelo 7.5s cubic-bezier(.45,.05,.55,.95) forwards; will-change: transform; filter: drop-shadow(0 4px 10px rgba(0,0,0,.25)); }
.mg-vuelo .mg-estela-v { font-size: 14px; letter-spacing: .35em; color: #9DB8E0; text-shadow: 0 0 6px rgba(255,255,255,.9); }
.mg-vuelo .mg-estela-v span { display: inline-block; animation: mg-vuelo-copo 1.2s ease-in infinite; }`;
    document.head.appendChild(st);
  }
  const capa = document.createElement("div");
  capa.setAttribute("aria-hidden", "true");
  capa.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:9997;";
  const trineo = document.createElement("div");
  trineo.className = "mg-vuelo";
  const estela = document.createElement("span");
  estela.className = "mg-estela-v";
  ["❄", "✦", "❄", "✦", "❄"].forEach((c, i) => {
    const sp = document.createElement("span");
    sp.textContent = c;
    sp.style.animationDelay = `${i * 0.18}s`;
    estela.appendChild(sp);
  });
  const santa = document.createElement("span");
  santa.textContent = "🎅";
  trineo.append(estela, santa);
  capa.appendChild(trineo);
  document.body.appendChild(capa);
  window.setTimeout(() => capa.remove(), 8200);
}

/** Va en el Inicio: en la ventana de Navidad, Papá Noel cruza la pantalla una vez por día (por usuario, en esta PC). */
export function VueloNavidad() {
  useEffect(() => {
    const hoy = hoyCba();
    if (fiestaDe(hoy)?.fiesta !== "navidad") return;
    if (new URLSearchParams(window.location.search).get("saludo")) return; // la vista previa lo maneja aparte
    let cancelado = false;
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelado) return;
      const clave = `mg-vuelo-navidad-${hoy}-${data.session?.user.id ?? "anon"}`;
      // Ya cruzó hoy, o ya cerró el saludo de hoy: no se repite en cada recarga
      if (leer(clave) || leer(claveCerrado("navidad", hoy))) return;
      guardar(clave);
      window.setTimeout(vueloPapaNoel, 900);
    });
    return () => {
      cancelado = true;
    };
  }, []);
  return null;
}

function ElementosFlotantes({ fiesta }: { fiesta: Fiesta }) {
  const emojis = TEXTO[fiesta].emojis;
  return (
    <div aria-hidden className="mg-fiesta-flota pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: 12 }, (_, i) => (
        <span
          key={i}
          className="absolute select-none opacity-75"
          style={{
            // Solo por los bordes, para no tapar el texto
            left: i % 2 === 0 ? `${4 + (i % 3) * 3}%` : `${85 + (i % 3) * 3}%`,
            top: `${6 + Math.floor(i / 2) * 15}%`,
            animationDelay: `${(i % 6) * 0.45}s`,
            animationDuration: `${4 + (i % 4)}s`,
            fontSize: `${18 + ((i * 7) % 16)}px`,
          }}
        >
          {emojis[i % emojis.length]}
        </span>
      ))}
      {fiesta === "navidad" ? (
        // Papá Noel cruzando de lado a lado por arriba, con una estela de nieve
        <span className="mg-papanoel absolute left-0 top-3 flex items-center gap-1 text-3xl">
          <span className="mg-estela text-sm tracking-[0.3em] text-white/70">❄ ✦ ❄ ✦</span>
          <span>🎅</span>
        </span>
      ) : (
        // Estrella fugaz en diagonal por la esquina superior, con estela dorada
        <span className="mg-fugaz absolute text-2xl">
          <span className="mg-cola" />
          🌠
        </span>
      )}
      <style>{`
        @keyframes mg-papanoel { 0% { transform: translateX(-30%); opacity: 0; } 6% { opacity: 1; } 55% { opacity: 1; } 62%, 100% { transform: translateX(var(--mg-ancho)); opacity: 0; } }
        .mg-papanoel { --mg-ancho: 560px; animation: mg-papanoel 9s linear infinite; }
        .mg-estela { filter: drop-shadow(0 0 4px rgba(255,255,255,.6)); }
        @keyframes mg-fugaz { 0% { transform: translate(0, 0) rotate(0); opacity: 0; } 4% { opacity: 1; } 22% { transform: translate(260px, 120px); opacity: 0; } 100% { transform: translate(260px, 120px); opacity: 0; } }
        .mg-fugaz { left: 48%; top: -6px; animation: mg-fugaz 4.5s ease-out infinite; }
        .mg-cola { position: absolute; right: 70%; top: 45%; width: 90px; height: 2px; transform: rotate(25deg); transform-origin: right center;
          background: linear-gradient(90deg, rgba(212,175,55,0), rgba(212,175,55,.9)); border-radius: 2px; box-shadow: 0 0 6px rgba(212,175,55,.8); }
        @media (prefers-reduced-motion: reduce) { .mg-papanoel, .mg-fugaz { display: none; } }
        @keyframes mg-fiesta-flotar { 0%,100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-12px) rotate(4deg); } }
        .mg-fiesta-flota span { animation: mg-fiesta-flotar ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .mg-fiesta-flota span { animation: none; } }
      `}</style>
    </div>
  );
}

/** Va en el layout del portal: se abre solo al entrar (una vez por día) y con el botón de Inicio. */
export function SaludoFiestas() {
  const { data: roles = [] } = useQuery(myRolesQuery);
  const [abierto, setAbierto] = useState(false);
  const [actual, setActual] = useState<{ fiesta: Fiesta; foco: boolean } | null>(null);

  // Apertura automática: una vez por día, por usuario, en esta PC
  useEffect(() => {
    const hoy = hoyCba();
    const f = fiestaDe(hoy);
    if (!f) return;
    // Con ?saludo=… manda la vista previa
    if (new URLSearchParams(window.location.search).get("saludo")) return;
    let cancelado = false;
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelado) return;
      const clave = `mg-saludo-${f.fiesta}-${hoy}-${data.session?.user.id ?? "anon"}`;
      if (leer(clave)) return;
      guardar(clave);
      setActual(f);
      setAbierto(true);
      void festejo(f.fiesta, f.foco);
    });
    return () => {
      cancelado = true;
    };
  }, []);

  // Vista previa para admin/senior: ?saludo=navidad | ?saludo=anonuevo
  useEffect(() => {
    if (!canEdit(roles)) return;
    const p = new URLSearchParams(window.location.search).get("saludo");
    if (p !== "navidad" && p !== "anonuevo") return;
    setActual({ fiesta: p, foco: true });
    setAbierto(true);
    void festejo(p, true);
    if (p === "navidad") window.setTimeout(vueloPapaNoel, 900);
  }, [roles]);

  // Botón «Ver saludo» del Inicio
  useEffect(() => {
    const abrir = () => {
      const f = fiestaDe(hoyCba());
      if (!f) return;
      setActual(f);
      setAbierto(true);
      void festejo(f.fiesta, f.foco);
    };
    window.addEventListener(EVENTO, abrir);
    return () => window.removeEventListener(EVENTO, abrir);
  }, []);

  if (!actual) return null;
  const t = TEXTO[actual.fiesta];
  const cambiar = (v: boolean) => {
    setAbierto(v);
    if (!v) {
      // Cerrado hoy: el botón de Inicio se oculta hasta mañana
      guardar(claveCerrado(actual.fiesta, hoyCba()));
      window.dispatchEvent(new Event(CERRADO));
    }
  };
  const anio = Number(hoyCba().slice(0, 4)) + (actual.fiesta === "anonuevo" && hoyCba().slice(5, 7) === "12" ? 1 : 0);

  return (
    <Dialog open={abierto} onOpenChange={cambiar}>
      <DialogContent className="max-w-lg overflow-hidden rounded-2xl border border-gold/30 bg-transparent p-0 shadow-2xl [&>button]:z-10 [&>button]:text-ink-foreground">
        <div className="ink-panel relative rounded-2xl px-14 pb-9 pt-14 text-center">
          <ElementosFlotantes fiesta={actual.fiesta} />
          <p className="eyebrow relative">{t.eyebrow(anio)}</p>
          <span className="gold-rule relative mx-auto mt-3" aria-hidden />
          <p className="relative mt-5 text-5xl" aria-hidden>
            {actual.fiesta === "navidad" ? "🎄" : "🥂"}
          </p>
          <DialogTitle className="relative mx-auto mt-5 max-w-sm text-balance font-display text-3xl leading-snug md:text-[2.1rem]">{t.titulo}</DialogTitle>
          <DialogDescription className="relative mx-auto mt-5 max-w-sm text-balance text-base leading-relaxed text-ink-foreground/85">
            {t.mensaje}
          </DialogDescription>
          <p className="relative mt-5 text-sm text-gold-soft">Mansilla Garzón &amp; Asoc.</p>
          <Button className="relative mt-6" onClick={() => cambiar(false)}>
            ¡Gracias!
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Botón discreto para el Inicio: solo aparece en las fechas del saludo. */
export function BotonSaludo() {
  const hoy = hoyCba();
  const f = fiestaDe(hoy);
  const [cerrado, setCerrado] = useState(() => !!f && !!leer(claveCerrado(f.fiesta, hoy)));
  useEffect(() => {
    const ver = () => setCerrado(!!f && !!leer(claveCerrado(f.fiesta, hoyCba())));
    window.addEventListener(CERRADO, ver);
    return () => window.removeEventListener(CERRADO, ver);
  }, [f?.fiesta]);
  // Fuera de las fechas, o si ya lo cerraste hoy, no aparece nada
  if (!f || cerrado) return null;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENTO))}
      className="relative mt-3 inline-flex items-center gap-1 text-[11px] text-ink-foreground/45 transition-colors hover:text-gold-soft"
    >
      <span aria-hidden>{f.fiesta === "navidad" ? "🎄" : "🥂"}</span> {TEXTO[f.fiesta].boton}
    </button>
  );
}
