# Portal del Estudio · notas para agentes

- Stack: TanStack Start + React + Tailwind, Supabase (base, login, archivos), deploy en Vercel desde `main`.
- Estructura de la base: `supabase/schema.sql` (sin datos). Documentos y Tablero viven en `supabase/portal-documentos-tablero.sql`.
- Cambios de base: Alejo los pega a mano en el SQL Editor de Supabase. Entregar siempre un SQL consolidado, idempotente y ordenado por secciones; nunca suponer que se aplicó solo.

- Permisos: roles en tabla user_roles (admin/senior) con has_role/can_edit en RLS; nunca en profiles — evita escalada de privilegios.
- Internal human chat uses membership-scoped RLS and atomic database RPCs for conversation creation and membership changes; this prevents access to other conversations and duplicate direct chats. Only group creators add members.
- Internal chat conversation IDs live in dedicated routes, and Realtime subscriptions invalidate scoped queries with unmount cleanup; this preserves reload history without leaking subscriptions.
- Generate debt-free PDFs client-side from a sanitized official PDF base, replacing only identity and dates; this preserves original artwork without publishing example debtor data.
- Keep quick and full portal guides driven by shared step definitions; interactive references must use existing typed routes to prevent instructions drifting from navigation.

- Asistente IA: server function `askAssistant` (API de Anthropic, `ANTHROPIC_API_KEY`) responde solo con `articles`; hilos y mensajes con RLS por usuario.

## Regla fija · Tablero: «Cuentas con PP activo»

- Lo que mide Naranja X son **cuentas con plan de pago activo a hoy**.
- Fuente oficial: la columna «Refinanciaciones Activas» de la hoja «tablero EQUIPO» (por equipo y Total general), cargada a mano por quien arma el Excel y fija el objetivo. Se respeta tal cual aunque sea manual. Se guarda en `carteras.planes_excel` y `tablero_resumen()` / `guardar_historial()` la usan antes que cualquier conteo.
- Solo si el Excel no la trae, se cuenta desde Hoja1 el plan activo a hoy: `Fecha_vto_cuota` cargada, `Cancela deuda` distinto de 1 y `Situación` que no sea plan caído. Nunca contar `ID_plan` solo: incluye cuentas ya canceladas.
- No cambiar esta regla sin pedido expreso de Alejo.
- La columna «Abogado» de Hoja1 viene con letra y ceros: «A1135», «A0111». Siempre es la cartera 1135 y 111: se compara sin letras ni ceros a la izquierda. El archivo de la 111 seguirá viniendo como «A0111»; no tratarlo como error.

## Regla fija · Tablero: lo que dice el Excel manda

- El cuadro «Cómo vamos» de «tablero EQUIPO» se respeta tal cual, aunque haya valores escritos a mano: objetivos (col. M), VAMOS (col. O) y Falta (col. P) de cada fila, cobranza, ranking y «Refinanciaciones Activas». Se guardan en `carteras` (`vamos_excel`, `planes_excel`, etc.) y en el total de la cartera (o su único equipo) mandan sobre el cálculo desde Hoja1. Si la fila trae solo la Falta (sin VAMOS), se respeta esa Falta.
- Cartera 111: equipo único «Equipo R 111» (Hoja1 trae «Equipo de Gestión» vacío o #N/D). Mide también «Canceladas». Por ahora se mide solo contra el objetivo al 100 %: sin zona premio del 90 % ni textos de premio (`SIN_PREMIO`). La 1135 sí usa zona premio = 90 % de cada meta (col. K del Excel = M × 0,9).
