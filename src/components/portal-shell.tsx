import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  LibraryBig,
  BookmarkCheck,
  LogOut,
  Layers,
  MessageSquareText,
  FileCheck2,
  Contact,
  UserRound,
  ShieldCheck,
  Users,
  Sparkles,
  Lightbulb,
  Menu,
  CalendarClock,
  CalendarRange,
  CalendarDays,
  BarChart3,
  HeartHandshake,
  Search,
  Globe,
  Target,
  GraduationCap,
  Star,
  MessagesSquare,
  ChevronDown,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { profileQuery } from "@/lib/kb";
import { NotificationsBell } from "@/components/notifications-bell";
import { myRolesQuery } from "@/lib/roles";
import { unreadQuery } from "@/lib/internal-chat";
import { InstantSearch } from "@/components/instant-search";
import { PortalGuide } from "@/components/portal-guide";
import { AssistantWidget } from "@/components/assistant-widget";
import { BrandLock } from "@/components/brand";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const INICIO = {
  to: "/dashboard",
  label: "Inicio",
  icon: LayoutDashboard,
  hint: "Novedades, cumpleaños y reconocimientos",
} as const;
const SUGERENCIAS = {
  to: "/sugerencias",
  label: "Sugerencias",
  icon: Lightbulb,
  hint: "Buzón interno",
} as const;
const ACCESOS = {
  to: "/accesos",
  label: "Accesos y permisos",
  icon: ShieldCheck,
  hint: "Roles del equipo (solo Admin)",
} as const;

const MENUS = [
  {
    label: "Herramientas",
    items: [
      {
        to: "/tablero",
        label: "Tablero diario",
        icon: Target,
        hint: "Cómo vamos: objetivos del equipo",
      },
      { to: "/padrones", label: "Padrones", icon: Layers, hint: "Buscar por DNI y cargar Excel" },
      {
        to: "/planes",
        label: "Planes de pago",
        icon: CalendarClock,
        hint: "Seguimiento, alertas y vencimientos",
      },
      {
        to: "/envios",
        label: "Cronograma de envíos",
        icon: CalendarRange,
        hint: "Qué sale cada día y por qué canal (admin y senior)",
        soloEditores: true,
      },
      {
        to: "/plantillas",
        label: "Plantillas",
        icon: MessageSquareText,
        hint: "Diarias y campañas de Chattigo",
      },
      { to: "/piso-deuda", label: "Piso de deuda", icon: ShieldCheck, hint: "Uso interno" },
      {
        to: "/documentos",
        label: "Documentos",
        icon: FileCheck2,
        hint: "Libre deuda, certificación y discriminación",
      },
      {
        to: "/resumen",
        label: "Resumen de Gestión",
        icon: BarChart3,
        hint: "Tablero: KPIs, ranking y evolución",
      },
    ],
  },
  {
    label: "Equipo y agenda",
    items: [
      {
        to: "/comunidad",
        label: "Comunidad",
        icon: HeartHandshake,
        hint: "Avisos, saludos y equipo",
      },
      { to: "/resenas", label: "Reseñas de Google", icon: Star, hint: "Lo que dicen los clientes" },
      {
        to: "/chat",
        label: "Chat interno",
        icon: MessagesSquare,
        hint: "Mensajes privados y grupos del equipo",
      },
      { to: "/equipos", label: "Equipos", icon: Users, hint: "Rojo, Verde, Azul, 1142 y 111" },
      {
        to: "/calendario",
        label: "Calendario",
        icon: CalendarDays,
        hint: "Feriados, cumpleaños y vacaciones",
      },
      { to: "/directorio", label: "Agenda", icon: Contact, hint: "Internos y WhatsApp" },
      { to: "/perfil", label: "Mi ficha", icon: UserRound, hint: "Tus datos y cumpleaños" },
    ],
  },
  {
    label: "Información",
    items: [
      {
        to: "/informacion",
        label: "Centro de información",
        icon: Search,
        hint: "Criterios, acuerdos, cuentas y preguntas",
      },
      {
        to: "/capacitacion",
        label: "Capacitación",
        icon: GraduationCap,
        hint: "Guía operativa: padrones, deuda, GM y carga espejo",
      },
      { to: "/browse", label: "Manuales", icon: LibraryBig, hint: "Manuales operativos completos" },
      {
        to: "/institucional",
        label: "Bienvenida",
        icon: Sparkles,
        hint: "Cultura, Día 1 y Quién es Quién",
      },
      { to: "/saved", label: "Guardados", icon: BookmarkCheck, hint: "Tus marcados" },
    ],
  },
] as const;

type Item =
  typeof INICIO | typeof SUGERENCIAS | typeof ACCESOS | (typeof MENUS)[number]["items"][number];

const WEB = "https://www.mansillayasoc.com.ar/";

const navLinkClass =
  "flex items-center gap-2.5 rounded-md px-2.5 py-1 text-sm text-ink-foreground/75 transition-colors hover:bg-ink-foreground/[0.08] hover:text-ink-foreground focus-visible:outline-2 focus-visible:outline-gold [&.active]:bg-gold-soft [&.active]:font-semibold [&.active]:text-ink";

/** Menú completo del portal: se usa en la barra lateral y, en pantallas angostas, en el cajón. */
function Navegacion({
  isAdmin,
  editor,
  unread,
  onNavigate,
}: {
  isAdmin: boolean;
  editor: boolean;
  unread: number;
  onNavigate?: () => void;
}) {
  const enlace = (item: Item) => (
    <Link
      key={item.to}
      to={item.to}
      title={item.hint}
      onClick={onNavigate}
      className={navLinkClass}
      activeProps={{ className: "active" }}
    >
      <item.icon className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{item.label}</span>
      {item.to === "/chat" && unread > 0 && (
        <span
          className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[10px] font-bold leading-5 text-destructive-foreground"
          aria-label={`${unread} mensajes sin leer`}
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
  return (
    <nav
      aria-label="Secciones del portal"
      className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-5"
    >
      {enlace(INICIO)}
      {MENUS.map((menu) => (
        <div key={menu.label} className="mt-4">
          <p className="px-2.5 pb-1 text-xs font-medium text-gold-soft/80">{menu.label}</p>
          {menu.items.filter((i) => editor || !("soloEditores" in i && i.soloEditores)).map(enlace)}
          {isAdmin && menu.label === "Equipo y agenda" && enlace(ACCESOS)}
        </div>
      ))}
      <div className="mt-4 border-t border-ink-foreground/10 pt-3">{enlace(SUGERENCIAS)}</div>
    </nav>
  );
}

export function PortalShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: profile } = useQuery(profileQuery);
  const { data: roles = [] } = useQuery(myRolesQuery);
  const [menuOpen, setMenuOpen] = useState(false);
  const { data: unreadMap = {} } = useQuery({ ...unreadQuery, enabled: !!profile });
  const unread = Object.values(unreadMap).reduce((a, b) => a + b, 0);
  useEffect(() => {
    if (!profile) return;
    const channel = supabase
      .channel("internal-chat-unread")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "internal_chat_messages" },
        () => queryClient.invalidateQueries({ queryKey: unreadQuery.queryKey }),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "internal_chat_reads" }, () =>
        queryClient.invalidateQueries({ queryKey: unreadQuery.queryKey }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile, queryClient]);

  const handleSignOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    router.invalidate();
    navigate({ to: "/auth", replace: true });
  };

  const fullName = (profile?.full_name ?? "").trim();
  const firstName = fullName.split(" ")[0];
  const isAdmin = roles.includes("admin");
  const roleLabel = isAdmin ? "Admin" : roles.includes("senior") ? "Senior" : "Gestor";
  const pathname = useRouterState({ select: (st) => st.location.pathname });

  return (
    <div className="min-h-screen bg-background lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col bg-ink text-ink-foreground lg:flex print:hidden">
        <BrandLock to="/dashboard" tone="inverted" className="px-5 pb-5 pt-4" />
        <Navegacion isAdmin={isAdmin} editor={isAdmin || roles.includes("senior")} unread={unread} />
      </aside>

      <header className="glass-bar sticky top-0 z-30 border-b border-border print:hidden">
        <div className="mx-auto flex h-16 max-w-[80rem] items-center gap-3 px-4 lg:px-8">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-card transition-colors hover:bg-secondary lg:hidden"
              aria-label="Abrir menú"
            >
              <Menu className="size-4" aria-hidden />
            </SheetTrigger>
            <SheetContent
              side="left"
              className="flex w-72 flex-col border-0 bg-ink p-0 text-ink-foreground"
            >
              <SheetTitle className="px-5 pb-4 pt-4 text-left">
                <BrandLock to="/dashboard" tone="inverted" />
              </SheetTitle>
              <Navegacion isAdmin={isAdmin} editor={isAdmin || roles.includes("senior")} unread={unread} onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>

          <InstantSearch className="min-w-0 max-w-xl flex-1" />
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <PortalGuide />
            <NotificationsBell />
            <DropdownMenu>
              <DropdownMenuTrigger className="ml-1 flex items-center gap-2 rounded-md py-1 pl-1 pr-2 text-left transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring">
                <span className="grid size-8 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {(fullName || "?").slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden leading-tight sm:block">
                  <span className="block text-sm font-semibold">{firstName || "Mi cuenta"}</span>
                  <span className="block text-xs text-muted-foreground">{roleLabel}</span>
                </span>
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem asChild>
                  <Link to="/perfil">
                    <UserRound aria-hidden /> Mi ficha
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={WEB} target="_blank" rel="noopener noreferrer">
                    <Globe aria-hidden /> Web del estudio
                  </a>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={handleSignOut}>
                  <LogOut aria-hidden /> Salir
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <main key={pathname} className="page-enter mx-auto max-w-[80rem] px-4 pb-24 pt-8 lg:px-8">
        {children}
      </main>
      {/* Fuera del encabezado: su desenfoque de fondo cambiaba de lugar los elementos fijos. */}
      <AssistantWidget />
    </div>
  );
}
