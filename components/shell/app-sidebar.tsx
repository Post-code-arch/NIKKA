"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ChevronsLeft, ChevronsRight, Clapperboard, Grid2x2, LayoutGrid, Smartphone, Type, type Icon } from "@/components/icons";
import { MobileAccessCard } from "@/components/projects/mobile-access";
import { useProjectStore } from "@/lib/store/project-store";
import { useShellStore } from "@/lib/store/shell-store";
import { useUiStore } from "@/lib/store/ui-store";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

/** The three views: a flat menu, one row each. */
const VIEWS: { href: string; label: string; icon: Icon }[] = [
  { href: "/brief", label: "Brief", icon: Type },
  { href: "/storyboard", label: "Storyboard", icon: Clapperboard },
  { href: "/canvas", label: "Canvas", icon: Grid2x2 },
];

const noop = () => () => {};
/** False on the server and during hydration: the persisted state only applies after. */
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

/**
 * Desktop sidebar, full height on the left: the menu of the three views, then the
 * open view's own content (brief, plans or bible, nodes or models), then « Autre »
 * (projects, phone). Reduces to a rail of icons with labels in bubbles. Phones use
 * the bottom tab bar instead.
 */
export function AppSidebar() {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const ui = useUiStore();
  const collapsed = hydrated && ui.sidebarCollapsed;
  const project = useProjectStore((s) => s.project);
  const setSlot = useShellStore((s) => s.setSlot);
  const [mobileCard, setMobileCard] = useState(false);
  const closeMobileCard = useCallback(() => setMobileCard(false), []);

  // Width for the rest of the layout (fixed elements placed beside the sidebar).
  useEffect(() => {
    document.documentElement.dataset.sidebar = collapsed ? "collapsed" : "open";
  }, [collapsed]);

  const current = VIEWS.findIndex((v) => pathname.startsWith(v.href));
  const toReview = project?.sequences.reduce((n, s) => n + s.shots.filter((sh) => sh.status === "to_review").length, 0) ?? 0;
  const badges: Record<string, { n: number; title: string }> = {
    "/storyboard": { n: toReview, title: `${toReview} plan${toReview > 1 ? "s" : ""} à valider` },
  };

  return (
    <aside
      aria-label="Navigation"
      className="side-panel relative z-30 flex h-full w-[var(--sidebar-w)] shrink-0 flex-col transition-[width] duration-200 max-md:hidden"
    >
      {/* Header: emblem, name, reduce. */}
      <div className={cn("flex h-16 shrink-0 items-center border-b", collapsed ? "justify-center" : "gap-3 px-5")}>
        {!collapsed && (
          <Link href="/storyboard" className="flex min-w-0 flex-1 items-center gap-3" title={`NIKKA · version ${process.env.NEXT_PUBLIC_NIKKA_VERSION ?? "dev"}`}>
            <Logo className="size-7 shrink-0" />
            <span className="text-[15px] font-medium tracking-wide">NIKKA</span>
            <span className="truncate font-mono text-[9px] text-muted-foreground/60">{process.env.NEXT_PUBLIC_NIKKA_VERSION?.split(" · ")[0]}</span>
          </Link>
        )}
        <button
          type="button"
          onClick={() => ui.setSidebarCollapsed(!collapsed)}
          aria-label={collapsed ? "Déplier la barre latérale" : "Réduire la barre latérale"}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        >
          {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
        </button>
      </div>

      {/* Menu: the three views. */}
      <nav className="shrink-0 px-3 pt-5 pb-4">
        <SectionLabel collapsed={collapsed}>Menu</SectionLabel>
        <ul className="relative space-y-1">
          {/* The open view's pill slides from row to row (rows: 40 px + 4 px gap). */}
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute top-0 h-10 rounded-xl bg-surface-2 transition-[transform,opacity] duration-300 ease-[var(--ease-out)]",
              collapsed ? "left-1/2 w-11 -translate-x-1/2" : "inset-x-0",
              current < 0 && "opacity-0",
            )}
            style={{ transform: `translateY(${Math.max(current, 0) * 44}px)` }}
          />
          {VIEWS.map((v, i) => {
            const badge = badges[v.href];
            return (
              <li key={v.href}>
                <Row
                  collapsed={collapsed}
                  href={v.href}
                  icon={v.icon}
                  label={v.label}
                  active={i === current}
                  pill={false}
                  badge={badge && badge.n > 0 ? badge : undefined}
                />
              </li>
            );
          })}
        </ul>
      </nav>

      {/* The open view's own content (portalled here by SidePanel). Hidden on the rail. */}
      <div ref={setSlot} className={cn("flex min-h-0 flex-1 flex-col border-t empty:border-t-0", collapsed && "hidden")} />
      {collapsed && <div className="flex-1" />}

      {/* Other: the projects, the phone. */}
      <div className="relative shrink-0 border-t px-3 pt-4 pb-4">
        <SectionLabel collapsed={collapsed}>Autre</SectionLabel>
        <ul className="space-y-1">
          <li>
            <Row collapsed={collapsed} href="/projects" icon={LayoutGrid} label="Projets" active={pathname.startsWith("/projects")} />
          </li>
          <li>
            <Row collapsed={collapsed} icon={Smartphone} label="Sur mobile" active={mobileCard} onClick={() => setMobileCard((o) => !o)} />
          </li>
        </ul>
        {mobileCard && <MobileAccessCard onClose={closeMobileCard} className="absolute bottom-3 left-full z-50 ml-3" />}
      </div>
    </aside>
  );
}

function SectionLabel({ collapsed, children }: { collapsed: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("pb-2 text-[10px] tracking-[0.16em] text-muted-foreground/70 uppercase", collapsed ? "text-center" : "px-3")}>{children}</div>
  );
}

/** Label in a white bubble beside the rail (reduced sidebar only). */
function Bubble({ children }: { children: React.ReactNode }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-x-1 -translate-y-1/2 rounded-xl bg-white px-3 py-1.5 text-[13px] whitespace-nowrap text-black opacity-0 shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-[opacity,translate] duration-150 ease-[var(--ease-out)] group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
    >
      {children}
    </span>
  );
}

function Badge({ n, title, className }: { n: number; title: string; className?: string }) {
  return (
    <span title={title} className={cn("grid h-5 min-w-5 place-items-center rounded-full bg-foreground px-1 text-[10px] font-medium text-background", className)}>
      {n}
    </span>
  );
}

function Row({
  collapsed,
  href,
  icon: I,
  label,
  active,
  pill = true,
  badge,
  onClick,
}: {
  collapsed: boolean;
  href?: string;
  icon: Icon;
  label: string;
  active: boolean;
  /** Draw the active background (false: a sliding pill behind the rows does it). */
  pill?: boolean;
  badge?: { n: number; title: string };
  onClick?: () => void;
}) {
  const cls = cn(
    "press group relative flex h-10 items-center rounded-xl text-[13px] outline-none focus-visible:ring-1 focus-visible:ring-ring",
    collapsed ? "mx-auto w-11 justify-center" : "w-full gap-3 px-3",
    active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
    active && pill && "bg-surface-2",
    collapsed && !active && "hover:ring-1 hover:ring-border",
    !collapsed && !active && "hover:bg-surface-2/50",
  );
  const body = (
    <>
      <I className="size-[18px] shrink-0" />
      {collapsed ? (
        <>
          <Bubble>{label}</Bubble>
          {badge && <Badge key={badge.n} {...badge} className="animate-badge absolute top-1/2 left-[calc(100%+10px)] -translate-y-1/2" />}
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-left">{label}</span>
          {badge && <Badge key={badge.n} {...badge} className="animate-badge" />}
        </>
      )}
    </>
  );
  return href ? (
    <Link href={href} className={cls} aria-current={active ? "page" : undefined}>
      {body}
    </Link>
  ) : (
    <button type="button" className={cls} onClick={onClick} aria-pressed={active}>
      {body}
    </button>
  );
}
