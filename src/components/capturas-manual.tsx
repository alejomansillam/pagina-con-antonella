import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { canEdit, myRolesQuery } from "@/lib/roles";
import { subirCapturas } from "@/lib/manual-imagenes";

/** Admin/senior: sube las capturas (con datos tapados) de los manuales de sistemas. Solo aparece si el manual las usa. */
export function CapturasManual({ body }: { body: string }) {
  const { data: roles = [] } = useQuery(myRolesQuery);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!canEdit(roles) || !/\/__l5e\/|\/manuales\/sistemas\//.test(body)) return null;

  const subir = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const { ok, omitidos } = await subirCapturas([...files]);
      if (ok.length) toast.success(`Capturas subidas: ${ok.length}. Recargá la página para verlas.`);
      if (omitidos.length) toast.error(`No reconozco: ${omitidos.join(", ")}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(/bucket|not found/i.test(msg) ? "Falta correr el SQL «manuales-capturas.sql» en Supabase." : msg);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-border p-4 text-sm">
      <span className="text-muted-foreground">Capturas del manual (solo admin/senior):</span>
      <input ref={input} type="file" accept="image/webp,image/png,image/jpeg" multiple className="hidden" onChange={(e) => subir(e.target.files)} />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
        Subir capturas
      </Button>
    </div>
  );
}
