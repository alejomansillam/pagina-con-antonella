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
export function fiestaDe(fecha: string): { fiesta: Fiesta; foco: boolean; md: string } | null {
  const md = fecha.slice(5);
  if (md >= "12-23" && md <= "12-26") return { fiesta: "navidad", foco: md === "12-24" || md === "12-25", md };
  if (md >= "12-29" || md <= "01-02") return { fiesta: "anonuevo", foco: md === "12-30" || md === "12-31" || md === "01-01", md };
  return null;
}

/** El 31 de diciembre es el gran día: más fuegos, estrella fugaz por todo el Inicio y cuenta regresiva. */
const esFinDeAnio = (md?: string) => md === "12-31";

/** Encabezado y título de Año Nuevo según el día. */
function textosAnoNuevo(md: string | undefined, anio: number) {
  if (md === "12-31") return { eyebrow: `31 de diciembre · Último día de ${anio - 1}`, titulo: "¡Feliz Año Nuevo, equipo!" };
  if (md === "01-01") return { eyebrow: `1.º de enero de ${anio}`, titulo: `¡Bienvenido ${anio}!` };
  return { eyebrow: `Año Nuevo ${anio}`, titulo: "¡Feliz Año Nuevo, equipo!" };
}

/** Cuenta regresiva hasta la medianoche del 31 (hora de Córdoba). */
function CuentaRegresiva({ anio }: { anio: number }) {
  const meta = new Date(`${anio}-01-01T00:00:00-03:00`).getTime();
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setAhora(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const ms = meta - ahora;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return (
    <p className="relative mx-auto mt-5 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-sm font-medium text-gold-soft">
      <span aria-hidden>⏳</span> Faltan {h > 0 ? `${h} h ` : ""}
      {m} min para {anio}
    </p>
  );
}

const TEXTO: Record<Fiesta, { eyebrow: (y: number) => string; titulo: string; mensaje: string; emojis: string[]; colores: string[]; boton: string }> = {
  navidad: {
    eyebrow: (y) => `Navidad ${y}`,
    titulo: "¡Feliz Navidad, equipo!",
    mensaje:
      "Gracias por el compromiso, el compañerismo y cada día compartido. Que estas fiestas traigan paz, descanso y lindos momentos con los suyos.",
    emojis: ["🎄", "🔔", "✨", "⭐", "🎁", "❄️"],
    colores: ["#C0392B", "#1E8449", "#D4AF37", "#FFFFFF", "#2B3E5C"],
    boton: "Ver saludo de Navidad",
  },
  anonuevo: {
    eyebrow: (y) => `Año Nuevo ${y}`,
    titulo: "¡Feliz Año Nuevo, equipo!",
    mensaje:
      "Cerramos un año de trabajo compartido, de desafíos que sacamos adelante juntos y de mucho compañerismo. Gracias a cada uno por el esfuerzo y la buena energía de todos los días. Que el año que empieza nos encuentre con salud, alegría, nuevos proyectos y el mismo gran equipo de siempre. ¡Brindamos por ustedes!",
    emojis: ["🥂", "🎆", "🍾", "✨", "🎇", "🎉"],
    colores: ["#D4AF37", "#F5E6A8", "#C0C0C0", "#2B3E5C", "#FFFFFF"],
    boton: "Ver saludo de Año Nuevo",
  },
};

/** Papá Noel en su trineo con tres renos (ilustración propia del portal, SVG estático). */
const TRINEO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 150" width="100%" height="100%"> <path d="M150 92 C 200 70, 250 78, 300 70 S 370 62, 392 58" fill="none" stroke="#7a4a1f" stroke-width="2"/> <defs><g id="reno"> <ellipse cx="0" cy="0" rx="22" ry="11" fill="#b07a3c"/> <ellipse cx="-4" cy="4" rx="12" ry="5" fill="#e8cfa6"/> <path d="M-16 6 l-8 16 M-8 8 l-2 18 M12 8 l8 15 M18 4 l14 10" stroke="#8a5a2b" stroke-width="4" stroke-linecap="round"/> <path d="M14 -6 q8 -10 14 -14" stroke="#b07a3c" stroke-width="8" stroke-linecap="round"/> <circle cx="30" cy="-22" r="9" fill="#b07a3c"/> <ellipse cx="38" cy="-19" rx="5" ry="4" fill="#c9905a"/> <circle cx="42" cy="-19" r="2.6" fill="#d62f2f"/> <circle cx="31" cy="-25" r="1.6" fill="#2b1a0e"/> <path d="M26 -30 l-4 -12 m2 6 l-6 -3 M32 -31 l4 -12 m-2 6 l6 -3" stroke="#6b4423" stroke-width="2.4" stroke-linecap="round" fill="none"/> <path d="M22 -14 q8 6 16 0" stroke="#d62f2f" stroke-width="4" fill="none" stroke-linecap="round"/> <path d="M-22 -2 q-6 -4 -8 2" stroke="#e8cfa6" stroke-width="4" stroke-linecap="round" fill="none"/> </g></defs> <use href="#reno" transform="translate(232 98)"/> <use href="#reno" transform="translate(300 88)"/> <use href="#reno" transform="translate(366 78)"/> <path d="M20 118 h118 q14 0 16 -12" fill="none" stroke="#d4af37" stroke-width="5" stroke-linecap="round"/> <path d="M40 118 v-10 M120 118 v-10" stroke="#d4af37" stroke-width="4"/> <path d="M14 70 q-4 30 22 38 h96 q22 0 26 -26 l4 -16 h-22 q-6 14 -20 14 h-60 q-14 0 -20 -16 z" fill="#d62f2f"/> <path d="M30 104 h104" stroke="#a51f1f" stroke-width="3"/> <path d="M12 72 q-10 -26 10 -36 q16 -8 28 6 q10 14 0 30 z" fill="#8B1E1E"/> <path d="M24 38 q6 -8 14 -2" stroke="#7a1d1d" stroke-width="4" fill="none" stroke-linecap="round"/> <ellipse cx="84" cy="66" rx="24" ry="20" fill="#d62f2f"/> <rect x="62" y="68" width="44" height="6" rx="3" fill="#2b1a0e"/> <rect x="80" y="67" width="8" height="8" rx="1.5" fill="#d4af37"/> <circle cx="86" cy="36" r="14" fill="#f6d2b8"/> <path d="M70 38 q16 30 32 0 q-4 8 -16 8 q-12 0 -16 -8 z" fill="#ffffff"/> <path d="M79 44 q7 4 14 0" stroke="#e7e7e7" stroke-width="3" fill="none" stroke-linecap="round"/> <circle cx="81" cy="34" r="1.8" fill="#2b1a0e"/><circle cx="91" cy="34" r="1.8" fill="#2b1a0e"/> <circle cx="86" cy="38" r="2.4" fill="#e89b84"/> <path d="M71 28 q14 -26 34 -10 q6 6 6 14 l-6 -2 q-2 -8 -10 -10 z" fill="#d62f2f"/> <rect x="69" y="24" width="34" height="7" rx="3.5" fill="#ffffff"/> <circle cx="111" cy="33" r="5" fill="#ffffff"/> <path d="M104 58 q14 -10 16 -26" stroke="#d62f2f" stroke-width="9" stroke-linecap="round" fill="none"/> <circle cx="120" cy="28" r="6" fill="#ffffff"/> </svg>`;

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
async function festejo(fiesta: Fiesta, foco: boolean, gran = false) {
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
  } else if (gran) {
    // 31 de diciembre: show de fuegos con cañones a los costados y lluvia dorada
    for (let i = 0; i < 10; i++) {
      window.setTimeout(() => {
        confetti({ ...base, particleCount: 90, spread: 360, startVelocity: 32, ticks: 110, gravity: 0.6, scalar: 1, origin: { x: 0.1 + Math.random() * 0.8, y: 0.15 + Math.random() * 0.35 } });
      }, i * 380);
    }
    const fin = Date.now() + 3200;
    const canones = () => {
      confetti({ ...base, particleCount: 4, angle: 60, spread: 55, startVelocity: 55, origin: { x: 0, y: 0.8 } });
      confetti({ ...base, particleCount: 4, angle: 120, spread: 55, startVelocity: 55, origin: { x: 1, y: 0.8 } });
      if (Date.now() < fin) requestAnimationFrame(canones);
    };
    canones();
    window.setTimeout(() => {
      confetti({ ...base, colors: ["#D4AF37", "#F5E6A8", "#FFF4C2"], particleCount: 160, spread: 160, startVelocity: 10, gravity: 0.35, ticks: 320, scalar: 0.8, origin: { x: 0.5, y: -0.1 } });
    }, 3800);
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
@keyframes mg-vuelo { 0% { transform: translate3d(-340px, 0, 0); } 25% { transform: translate3d(25vw, -18px, 0); }
  50% { transform: translate3d(50vw, 6px, 0); } 75% { transform: translate3d(75vw, -14px, 0); } 100% { transform: translate3d(calc(100vw + 60px), 0, 0); } }
@keyframes mg-vuelo-copo { 0% { opacity: .9; transform: translateY(0); } 100% { opacity: 0; transform: translateY(26px); } }
.mg-vuelo { position: absolute; top: 14vh; left: 0; display: flex; align-items: center; gap: 6px;
  animation: mg-vuelo 8s cubic-bezier(.45,.05,.55,.95) forwards; will-change: transform; filter: drop-shadow(0 4px 10px rgba(0,0,0,.25)); }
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
  santa.style.cssText = "display:block;width:280px;height:100px;";
  santa.innerHTML = TRINEO_SVG; // ilustración fija del portal, sin datos de usuario
  trineo.append(estela, santa);
  capa.appendChild(trineo);
  document.body.appendChild(capa);
  window.setTimeout(() => capa.remove(), 8600);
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

/** Estrella fugaz grande cruzando todo el Inicio en diagonal, con estela dorada (capa sin bloquear clics). */
export function estrellaFugazPantalla(veces = 3) {
  if (typeof window === "undefined" || sinMovimiento()) return;
  if (!document.getElementById("mg-fugaz-estilo")) {
    const st = document.createElement("style");
    st.id = "mg-fugaz-estilo";
    st.textContent = `
@keyframes mg-fugaz-p { 0% { transform: translate3d(-15vw, -10vh, 0); opacity: 0; } 8% { opacity: 1; } 85% { opacity: 1; }
  100% { transform: translate3d(110vw, 55vh, 0); opacity: 0; } }
.mg-fugaz-p { position: absolute; top: 4vh; left: 0; font-size: 46px; animation: mg-fugaz-p 2.6s ease-in forwards;
  filter: drop-shadow(0 0 10px rgba(212,175,55,.9)); }
.mg-fugaz-p::before { content: ""; position: absolute; right: 75%; top: 50%; width: 220px; height: 4px; border-radius: 4px;
  transform: rotate(26deg); transform-origin: right center;
  background: linear-gradient(90deg, rgba(212,175,55,0), rgba(245,230,168,.95)); box-shadow: 0 0 14px rgba(212,175,55,.9); }`;
    document.head.appendChild(st);
  }
  const capa = document.createElement("div");
  capa.setAttribute("aria-hidden", "true");
  capa.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:9997;";
  document.body.appendChild(capa);
  for (let i = 0; i < veces; i++) {
    window.setTimeout(() => {
      const e = document.createElement("span");
      e.className = "mg-fugaz-p";
      e.textContent = "🌠";
      e.style.top = `${2 + i * 9}vh`;
      capa.appendChild(e);
    }, i * 1400);
  }
  window.setTimeout(() => capa.remove(), veces * 1400 + 3000);
}

/** Va en el Inicio: el 31 de diciembre, estrellas fugaces y fuegos sobre todo el Inicio, una vez por día. */
export function ShowFinDeAnio() {
  useEffect(() => {
    const hoy = hoyCba();
    if (!esFinDeAnio(fiestaDe(hoy)?.md)) return;
    if (new URLSearchParams(window.location.search).get("saludo")) return;
    let cancelado = false;
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelado) return;
      const clave = `mg-show-31-${hoy}-${data.session?.user.id ?? "anon"}`;
      if (leer(clave)) return;
      guardar(clave);
      window.setTimeout(() => estrellaFugazPantalla(3), 1200);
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
        <span className="mg-papanoel absolute left-0 top-2 flex items-center gap-1">
          <span className="mg-estela text-sm tracking-[0.3em] text-white/70">❄ ✦ ❄ ✦</span>
          <span className="block h-[46px] w-[130px]" dangerouslySetInnerHTML={{ __html: TRINEO_SVG }} />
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
        .mg-papanoel { --mg-ancho: 600px; animation: mg-papanoel 9s linear infinite; }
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
  const [actual, setActual] = useState<{ fiesta: Fiesta; foco: boolean; md?: string | undefined } | null>(null);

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
      void festejo(f.fiesta, f.foco, esFinDeAnio(f.md));
    });
    return () => {
      cancelado = true;
    };
  }, []);

  // Vista previa para admin/senior: ?saludo=navidad | anonuevo | anonuevo31 (el 31) | anonuevo1 (el 1.º)
  useEffect(() => {
    if (!canEdit(roles)) return;
    const p = new URLSearchParams(window.location.search).get("saludo");
    const md = p === "anonuevo31" ? "12-31" : p === "anonuevo1" ? "01-01" : undefined;
    const fiesta: Fiesta | null = p === "navidad" ? "navidad" : p?.startsWith("anonuevo") ? "anonuevo" : null;
    if (!fiesta) return;
    setActual({ fiesta, foco: true, md });
    setAbierto(true);
    void festejo(fiesta, true, esFinDeAnio(md));
    if (fiesta === "navidad") window.setTimeout(vueloPapaNoel, 900);
    if (esFinDeAnio(md)) window.setTimeout(() => estrellaFugazPantalla(3), 1200);
  }, [roles]);

  // Botón «Ver saludo» del Inicio
  useEffect(() => {
    const abrir = () => {
      const f = fiestaDe(hoyCba());
      if (!f) return;
      setActual(f);
      setAbierto(true);
      void festejo(f.fiesta, f.foco, esFinDeAnio(f.md));
      if (f.fiesta === "navidad") window.setTimeout(vueloPapaNoel, 600);
      if (esFinDeAnio(f.md)) window.setTimeout(() => estrellaFugazPantalla(2), 900);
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
  const an = actual.fiesta === "anonuevo" ? textosAnoNuevo(actual.md, anio) : null;

  return (
    <Dialog open={abierto} onOpenChange={cambiar}>
      <DialogContent className="max-w-lg overflow-hidden rounded-2xl border border-gold/30 bg-transparent p-0 shadow-2xl [&>button]:z-10 [&>button]:text-ink-foreground">
        <div className="ink-panel relative rounded-2xl px-14 pb-9 pt-14 text-center">
          <ElementosFlotantes fiesta={actual.fiesta} />
          <p className="eyebrow relative">{an?.eyebrow ?? t.eyebrow(anio)}</p>
          <p className="relative mt-5 text-5xl" aria-hidden>
            {actual.fiesta === "navidad" ? "🎄" : "🥂"}
          </p>
          <DialogTitle className="relative mx-auto mt-5 max-w-sm text-balance font-serif text-3xl leading-snug md:text-[2.1rem]">{an?.titulo ?? t.titulo}</DialogTitle>
          <DialogDescription className="relative mx-auto mt-5 max-w-sm text-balance text-base leading-relaxed text-ink-foreground/85">
            {t.mensaje}
          </DialogDescription>
          {esFinDeAnio(actual.md) && <CuentaRegresiva anio={anio} />}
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
  // Fuera de las fechas no aparece nada. Si ya lo cerraste hoy se oculta, salvo los días de foco
  // (24 y 25 en Navidad; 30, 31 y 1.º en Año Nuevo), en que se puede repetir las veces que quieras.
  if (!f || (cerrado && !f.foco)) return null;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENTO))}
      className="relative mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
    >
      <span aria-hidden>{f.fiesta === "navidad" ? "🎄" : "🥂"}</span> {TEXTO[f.fiesta].boton}
    </button>
  );
}
