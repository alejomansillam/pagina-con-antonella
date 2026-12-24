import { createFileRoute } from "@tanstack/react-router";

import { Resenas } from "@/components/resenas";

export const Route = createFileRoute("/_authenticated/resenas")({
  head: () => ({
    meta: [
      { title: "Reseñas de Google — Portal del Estudio Mansilla Garzón & Asoc." },
      { name: "description", content: "Lo que dicen los clientes del estudio en Google." },
    ],
  }),
  component: Resenas,
});
