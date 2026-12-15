// Festejo liviano: confeti (canvas-confetti, ~6 KB, se carga recién al usarlo) + globos que suben.
// Todo va en una capa con pointer-events: none, así no bloquea clics, y se borra sola en ~4 s.
// Si la persona pidió menos movimiento en su sistema, no se anima nada.

const COLORES = ["#2B3E5C", "#D4AF37", "#E11D48", "#0EA5E9", "#10B981", "#F59E0B", "#8B5CF6"];
const ESTILO_ID = "mg-globos-estilo";

function asegurarEstilo() {
  if (document.getElementById(ESTILO_ID)) return;
  const st = document.createElement("style");
  st.id = ESTILO_ID;
  st.textContent = `
@keyframes mg-globo-sube {
  0%   { transform: translate3d(0, 0, 0) rotate(-4deg); opacity: 0; }
  8%   { opacity: 1; }
  50%  { transform: translate3d(var(--mg-dx), -60vh, 0) rotate(5deg); }
  100% { transform: translate3d(calc(var(--mg-dx) * -0.6), -125vh, 0) rotate(-3deg); opacity: 0.9; }
}
.mg-globo {
  position: absolute; bottom: -120px; width: 46px; height: 58px;
  border-radius: 50% 50% 48% 48% / 55% 55% 45% 45%;
  box-shadow: inset -7px -9px 0 rgba(0,0,0,.12), inset 6px 7px 0 rgba(255,255,255,.28);
  animation: mg-globo-sube var(--mg-dur) cubic-bezier(.35,.1,.4,1) var(--mg-delay) forwards;
  will-change: transform;
}
.mg-globo::before { /* nudo */
  content: ""; position: absolute; left: 50%; bottom: -6px; width: 10px; height: 8px;
  transform: translateX(-50%); background: inherit; clip-path: polygon(50% 0, 100% 100%, 0 100%);
}
.mg-globo::after { /* hilo */
  content: ""; position: absolute; left: 50%; top: 100%; width: 1px; height: 70px;
  margin-top: 2px; background: rgba(60,60,60,.45);
}`;
  document.head.appendChild(st);
}

function globos(cantidad = 12) {
  asegurarEstilo();
  const capa = document.createElement("div");
  capa.setAttribute("aria-hidden", "true");
  capa.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:9999;";
  for (let i = 0; i < cantidad; i++) {
    const g = document.createElement("span");
    g.className = "mg-globo";
    const escala = 0.75 + Math.random() * 0.5;
    g.style.left = `${4 + Math.random() * 90}vw`;
    g.style.width = `${46 * escala}px`;
    g.style.height = `${58 * escala}px`;
    g.style.background = COLORES[i % COLORES.length]!;
    g.style.setProperty("--mg-dx", `${Math.round((Math.random() - 0.5) * 120)}px`);
    g.style.setProperty("--mg-dur", `${(3 + Math.random() * 1.4).toFixed(2)}s`);
    g.style.setProperty("--mg-delay", `${(Math.random() * 0.6).toFixed(2)}s`);
    capa.appendChild(g);
  }
  document.body.appendChild(capa);
  window.setTimeout(() => capa.remove(), 5200);
}

async function confeti() {
  const confetti = (await import("canvas-confetti")).default;
  // disableForReducedMotion respeta la preferencia del sistema; el canvas no captura clics.
  const base = { colors: COLORES, disableForReducedMotion: true, zIndex: 9998 };
  confetti({ ...base, particleCount: 120, spread: 95, startVelocity: 42, origin: { y: 0.65 } });
  const fin = Date.now() + 900;
  const lluvia = () => {
    confetti({ ...base, particleCount: 4, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } });
    confetti({ ...base, particleCount: 4, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } });
    if (Date.now() < fin) requestAnimationFrame(lluvia);
  };
  lluvia();
}

/** Confeti + globos. No bloquea la página y se limpia sola. */
export function celebrar() {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  void confeti();
  globos();
}
