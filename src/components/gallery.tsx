import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronLeft, ChevronRight, ImagePlus, MessageCircle, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { myRolesQuery, canEdit } from "@/lib/roles";
import { cn } from "@/lib/utils";

type Photo = {
  id: string;
  url: string;
  caption: string;
  author_id: string | null;
  author_name: string;
  created_at: string;
};
type Reaction = { id: string; photo_id: string; user_id: string; emoji: string };
type Comment = { id: string; photo_id: string; user_id: string; author_name: string | null; body: string; created_at: string };

const BUCKET = "gallery";
const EMOJIS = ["❤️", "😂", "👏", "🎉", "🔥"];

async function signedUrl(path: string) {
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 30);
  return data?.signedUrl ?? "";
}

export const galleryQuery = {
  queryKey: ["gallery_photos"] as const,
  queryFn: async (): Promise<(Photo & { src: string })[]> => {
    const { data, error } = await supabase
      .from("gallery_photos")
      .select("id, url, caption, author_id, author_name, created_at")
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw error;
    const rows = (data ?? []) as Photo[];
    return Promise.all(rows.map(async (p) => ({ ...p, src: await signedUrl(p.url) })));
  },
};

/** Reacciones y comentarios de las fotos (si la base todavía no tiene las tablas, queda vacío). */
const socialQuery = {
  queryKey: ["gallery_social"] as const,
  queryFn: async () => {
    const [r, c, me] = await Promise.all([
      supabase.from("gallery_reactions").select("id, photo_id, user_id, emoji"),
      supabase.from("gallery_comments").select("id, photo_id, user_id, author_name, body, created_at").order("created_at"),
      supabase.auth.getUser(),
    ]);
    return {
      reactions: (r.error ? [] : r.data ?? []) as Reaction[],
      comments: (c.error ? [] : c.data ?? []) as Comment[],
      uid: me.data.user?.id ?? null,
      disponible: !r.error && !c.error,
    };
  },
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
};

async function miNombre(uid: string) {
  const { data } = await supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle();
  return data?.full_name ?? "";
}

const cuando = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  if (min < 60 * 24) return `hace ${Math.round(min / 60)} h`;
  return new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short" });
};

export function Gallery() {
  const qc = useQueryClient();
  const canal = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [abierta, setAbierta] = useState<number | null>(null);
  const { data: photos = [] } = useQuery(galleryQuery);
  const { data: social } = useQuery(socialQuery);
  const { data: roles = [] } = useQuery(myRolesQuery);
  const editor = canEdit(roles);

  // Dinámico: cualquier foto, reacción o comentario nuevo se ve al instante en todas las pantallas.
  useEffect(() => {
    const ch = supabase
      .channel(`galeria-${canal}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "gallery_photos" }, () => qc.invalidateQueries({ queryKey: ["gallery_photos"] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "gallery_reactions" }, () => qc.invalidateQueries({ queryKey: ["gallery_social"] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "gallery_comments" }, () => qc.invalidateQueries({ queryKey: ["gallery_social"] }))
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [canal, qc]);

  const porFoto = useMemo(() => {
    const m = new Map<string, { reacciones: Reaction[]; comentarios: Comment[] }>();
    for (const p of photos) m.set(p.id, { reacciones: [], comentarios: [] });
    for (const r of social?.reactions ?? []) m.get(r.photo_id)?.reacciones.push(r);
    for (const c of social?.comments ?? []) m.get(c.photo_id)?.comentarios.push(c);
    return m;
  }, [photos, social]);

  async function upload(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("El archivo tiene que ser una imagen");
      return;
    }
    setUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) throw new Error("Sesión no disponible");
      const ext = file.name.split(".").pop() ?? "jpg";
      const path = `${uid}/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file);
      if (upErr) throw upErr;
      const { error: insErr } = await supabase.from("gallery_photos").insert({
        url: path,
        caption: caption.trim(),
        author_id: uid,
        author_name: await miNombre(uid),
      });
      if (insErr) throw insErr;
      setCaption("");
      toast.success("Foto publicada en la galería");
      qc.invalidateQueries({ queryKey: ["gallery_photos"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir la foto");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove(photo: Photo) {
    if (!confirm("¿Eliminar esta foto? También se borran sus reacciones y comentarios.")) return;
    const { error } = await supabase.from("gallery_photos").delete().eq("id", photo.id);
    if (error) {
      toast.error("No se pudo eliminar la foto");
      return;
    }
    await supabase.storage.from(BUCKET).remove([photo.url]);
    toast.success("Foto eliminada");
    setAbierta(null);
    qc.invalidateQueries({ queryKey: ["gallery_photos"] });
  }

  const actual = abierta !== null ? photos[abierta] : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Pie de foto (opcional): desayuno de equipo, cierre de mes…"
          className="max-w-sm"
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
          }}
        />
        <Button size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
          <ImagePlus className="size-4" /> {uploading ? "Subiendo…" : "Subir foto"}
        </Button>
      </div>

      {photos.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Camera className="size-4" aria-hidden /> Todavía no hay fotos. ¡Subí la primera del equipo!
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {photos.map((p, i) => {
            const s = porFoto.get(p.id);
            const top = resumen(s?.reacciones ?? []);
            const n = s?.reacciones.length ?? 0;
            const nc = s?.comentarios.length ?? 0;
            return (
              <figure key={p.id} className="group overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md">
                <button type="button" onClick={() => setAbierta(i)} className="relative block w-full" aria-label={`Abrir foto${p.caption ? `: ${p.caption}` : ""}`}>
                  {p.src ? (
                    <img src={p.src} alt={p.caption || "Foto del equipo"} className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" loading="lazy" />
                  ) : (
                    <div className="grid aspect-square place-items-center text-muted-foreground">
                      <Camera className="size-6" aria-hidden />
                    </div>
                  )}
                  {p.caption && (
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2 text-left text-xs font-medium text-white">
                      {p.caption}
                    </span>
                  )}
                </button>
                <figcaption className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">{p.author_name || "Equipo"} · {cuando(p.created_at)}</span>
                  <button type="button" onClick={() => setAbierta(i)} className="flex shrink-0 items-center gap-2 hover:text-foreground">
                    {n > 0 && <span>{top.map((t) => t.emoji).join("")} {n}</span>}
                    <span className="inline-flex items-center gap-0.5"><MessageCircle className="size-3.5" aria-hidden /> {nc}</span>
                  </button>
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}

      <Dialog open={!!actual} onOpenChange={(o) => { if (!o) setAbierta(null); }}>
        <DialogContent className="max-w-5xl gap-0 overflow-hidden p-0">
          <DialogTitle className="sr-only">Foto del equipo</DialogTitle>
          {actual && (
            <Visor
              foto={actual}
              social={porFoto.get(actual.id) ?? { reacciones: [], comentarios: [] }}
              uid={social?.uid ?? null}
              disponible={social?.disponible ?? false}
              puedeBorrar={editor || (!!social?.uid && actual.author_id === social.uid)}
              editor={editor}
              onBorrar={() => void remove(actual)}
              onPrev={abierta! > 0 ? () => setAbierta(abierta! - 1) : undefined}
              onNext={abierta! < photos.length - 1 ? () => setAbierta(abierta! + 1) : undefined}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function resumen(rs: Reaction[]) {
  const c = new Map<string, number>();
  for (const r of rs) c.set(r.emoji, (c.get(r.emoji) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([emoji, n]) => ({ emoji, n }));
}

function Visor({ foto, social, uid, disponible, puedeBorrar, editor, onBorrar, onPrev, onNext }: {
  foto: Photo & { src: string };
  social: { reacciones: Reaction[]; comentarios: Comment[] };
  uid: string | null;
  disponible: boolean;
  puedeBorrar: boolean;
  editor: boolean;
  onBorrar: () => void;
  onPrev: (() => void) | undefined;
  onNext: (() => void) | undefined;
}) {
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "ArrowLeft") onPrev?.();
      if (e.key === "ArrowRight") onNext?.();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onPrev, onNext]);

  useEffect(() => { fin.current?.scrollIntoView({ block: "nearest" }); }, [social.comentarios.length]);

  const refrescar = () => qc.invalidateQueries({ queryKey: ["gallery_social"] });

  const reaccionar = async (emoji: string) => {
    if (!uid) return;
    const mia = social.reacciones.find((r) => r.user_id === uid && r.emoji === emoji);
    const { error } = mia
      ? await supabase.from("gallery_reactions").delete().eq("id", mia.id)
      : await supabase.from("gallery_reactions").insert({ photo_id: foto.id, user_id: uid, emoji });
    if (error) toast.error("No se pudo guardar la reacción");
    refrescar();
  };

  const comentar = async () => {
    if (!uid || !texto.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("gallery_comments").insert({
      photo_id: foto.id, user_id: uid, author_name: await miNombre(uid), body: texto.trim(),
    });
    setBusy(false);
    if (error) { toast.error("No se pudo publicar el comentario"); return; }
    setTexto("");
    refrescar();
  };

  const borrarComentario = async (c: Comment) => {
    const { error } = await supabase.from("gallery_comments").delete().eq("id", c.id);
    if (error) toast.error("No se pudo borrar"); else refrescar();
  };

  return (
    <div className="grid max-h-[85vh] md:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
      <div className="relative flex items-center justify-center bg-black">
        {foto.src ? (
          <img src={foto.src} alt={foto.caption || "Foto del equipo"} className="max-h-[85vh] w-full object-contain" />
        ) : (
          <Camera className="size-10 text-white/50" aria-hidden />
        )}
        {onPrev && (
          <button onClick={onPrev} aria-label="Foto anterior" className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white hover:bg-black/70">
            <ChevronLeft className="size-5" />
          </button>
        )}
        {onNext && (
          <button onClick={onNext} aria-label="Foto siguiente" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white hover:bg-black/70">
            <ChevronRight className="size-5" />
          </button>
        )}
      </div>

      <div className="flex max-h-[85vh] min-h-0 flex-col">
        <div className="border-b border-border p-4 pr-12">
          <p className="font-medium">{foto.author_name || "Equipo"}</p>
          <p className="text-xs text-muted-foreground">{new Date(foto.created_at).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" })}</p>
          {foto.caption && <p className="mt-2 text-sm">{foto.caption}</p>}
          {puedeBorrar && (
            <button onClick={onBorrar} className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive">
              <Trash2 className="size-3.5" aria-hidden /> Eliminar foto
            </button>
          )}
        </div>

        {!disponible ? (
          <p className="p-4 text-sm text-muted-foreground">Las reacciones y comentarios se activan cuando se corra el SQL de fotos en Supabase.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5 border-b border-border p-3">
              {EMOJIS.map((e) => {
                const n = social.reacciones.filter((r) => r.emoji === e).length;
                const mia = social.reacciones.some((r) => r.emoji === e && r.user_id === uid);
                return (
                  <button
                    key={e}
                    onClick={() => void reaccionar(e)}
                    aria-pressed={mia}
                    aria-label={`Reaccionar con ${e}`}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm transition-all hover:-translate-y-0.5",
                      mia ? "border-primary bg-primary/10 font-semibold" : "border-border hover:bg-secondary",
                    )}
                  >
                    <span>{e}</span>{n > 0 && <span className="text-xs">{n}</span>}
                  </button>
                );
              })}
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              {social.comentarios.length === 0 && <p className="text-sm text-muted-foreground">Sé el primero en comentar.</p>}
              {social.comentarios.map((c) => (
                <div key={c.id} className="group/c text-sm">
                  <p>
                    <span className="font-semibold">{c.author_name || "Alguien del equipo"}</span>{" "}
                    <span className="whitespace-pre-line">{c.body}</span>
                  </p>
                  <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    {cuando(c.created_at)}
                    {(c.user_id === uid || editor) && (
                      <button onClick={() => void borrarComentario(c)} className="opacity-0 transition-opacity hover:text-destructive group-hover/c:opacity-100">Borrar</button>
                    )}
                  </p>
                </div>
              ))}
              <div ref={fin} />
            </div>

            <form
              onSubmit={(e) => { e.preventDefault(); void comentar(); }}
              className="flex gap-2 border-t border-border p-3"
            >
              <Input value={texto} maxLength={500} onChange={(e) => setTexto(e.target.value)} placeholder="Escribí un comentario…" aria-label="Comentario" />
              <Button type="submit" size="icon" disabled={busy || !texto.trim()} aria-label="Publicar comentario">
                <Send className="size-4" />
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
