import { supabase } from "@/integrations/supabase/client";

// Capturas de los manuales de sistemas (Gestión de Mora y Abogados Naranja X).
// Los artículos se escribieron en Lovable con rutas «/__l5e/assets-v1/…» que fuera de Lovable no existen.
// Acá se traducen a capturas propias, con los datos personales de los deudores tapados, guardadas en el
// almacenamiento privado del portal (bucket «manuales»). Solo las ve el equipo con sesión iniciada.

export const BUCKET_MANUALES = "manuales";

const POR_ID: Record<string, string> = {
  "1bc47adb-30a6-42b5-9e45-31ac0191f3dd": "gm-general",
  "9c584663-4563-4fa7-8297-8ab202ca977c": "gm-mailing",
  "b9703d1c-99ec-4562-9ee1-e9797948a946": "gm-economicos",
  "c985f540-7250-4481-ac79-d85b7a54c5fc": "nx-ingreso",
  "48b7d877-85f2-44d6-b648-114d37ac50e4": "nx-producto",
  "57891c2e-6c3d-49e4-9ecd-41822b28cbb9": "nx-cupones",
  "4a7bb834-de08-487d-8919-efec0478c0d9": "nx-refinanciaciones",
  "d02549b2-a9f8-4e4d-b4da-713e8b93178f": "nx-pagos",
};
export const CAPTURAS = Object.values(POR_ID);

export const esImagenManual = (src: string) => src.startsWith("/__l5e/") || src.startsWith("/manuales/sistemas/");

/** Nombre de la captura del portal para una ruta vieja de Lovable o «/manuales/sistemas/<nombre>». */
export function nombreCaptura(src: string): string | null {
  const id = /\/__l5e\/assets-v1\/([0-9a-f-]+)\//.exec(src)?.[1];
  return (id && POR_ID[id]) || /^\/manuales\/sistemas\/([\w-]+)/.exec(src)?.[1] || null;
}

const cache = new Map<string, Promise<string | null>>();

/** URL firmada (1 h) de la captura; null si todavía no se subió. */
export function imagenManual(src: string): Promise<string | null> {
  const nombre = nombreCaptura(src);
  if (!nombre) return Promise.resolve(null);
  if (!cache.has(nombre)) {
    cache.set(
      nombre,
      supabase.storage
        .from(BUCKET_MANUALES)
        .createSignedUrl(`sistemas/${nombre}.webp`, 3600)
        .then(({ data }) => data?.signedUrl ?? null)
        .catch(() => null),
    );
  }
  return cache.get(nombre)!;
}

/** Sube las capturas (admin/senior). Acepta solo los nombres conocidos: gm-general.webp, nx-pagos.webp, etc. */
export async function subirCapturas(files: File[]) {
  const ok: string[] = [];
  const omitidos: string[] = [];
  for (const f of files) {
    const nombre = f.name.replace(/\.(webp|png|jpe?g)$/i, "");
    if (!CAPTURAS.includes(nombre)) {
      omitidos.push(f.name);
      continue;
    }
    const { error } = await supabase.storage
      .from(BUCKET_MANUALES)
      .upload(`sistemas/${nombre}.webp`, f, { upsert: true, contentType: f.type || "image/webp" });
    if (error) throw error;
    cache.delete(nombre);
    ok.push(nombre);
  }
  return { ok, omitidos };
}
