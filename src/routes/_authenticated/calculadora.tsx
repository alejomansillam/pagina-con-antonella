import { createFileRoute, redirect } from "@tanstack/react-router";

// Dirección anterior: ahora vive en Documentos.
export const Route = createFileRoute("/_authenticated/calculadora")({
  beforeLoad: () => { throw redirect({ to: "/documentos", search: { tab: "discriminacion" }, replace: true }); },
});
