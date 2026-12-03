import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Dirección oficial del portal. Las anteriores redirigen acá.
const CANONICAL_HOST = "portal-gestion-mga.vercel.app";
const OLD_HOSTS = new Set(["pagina-con-antonella.vercel.app"]);

const canonicalHostMiddleware = createMiddleware().server(async ({ request, next }) => {
  const url = new URL(request.url);
  if (OLD_HOSTS.has(url.host)) {
    url.host = CANONICAL_HOST;
    url.protocol = "https:";
    return new Response(null, { status: 308, headers: { location: url.toString() } });
  }
  return next();
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [canonicalHostMiddleware, errorMiddleware, csrfMiddleware],
}));
