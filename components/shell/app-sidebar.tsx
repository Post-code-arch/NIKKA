"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronsLeft, ChevronsRight, ChevronUp, Clapperboard, Grid2x2, LayoutGrid, Smartphone, Type, type Icon } from "@/components/icons";
import { MobileAccessCard } from "@/components/projects/mobile-access";
import { useProjectStore } from "@/lib/store/project-store";
import { useShellStore } from "@/lib/store/shell-store";
import { useUiStore } from "@/lib/store/ui-store";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

/** Sub-items: a coloured dot each (as in the reference sidebar). */
const DOT = { violet: "#7c6cff", pink: "#e64fc4", red: "#ef4444" } as const;

type Sub = { id: string; label: string; count?: number; color: string; active: boolean; onPick: () => void };

const VIEWS: { href: string; label: string; icon: Icon }[] = [
  { href: "/projects", label: "Projets", icon: LayoutGrid },
  { href: "/brief", label: "Brief", icon: Type },
  { href: "/storyboard", label: "Storyboard", icon: Clapperboard },
  { href: "/canvas", label: "Canvas", icon: Grid2x2 },
];

const noop = () => () => {};
/** False on the server and during hydration: the persisted state only applies after. */
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

/**
 * Desktop sidebar, full height on the left: the app's menu (the views; the open
 * one unfolds its sections), then the open view's own content (brief, plans and
 * bible, nodes and models), then « Autre ». Reduces to a rail of icons with
 * labels in bubbles. Phones use the bottom tab bar instead.
 */
export function AppSidebar() {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const ui = useUiStore();
  const collapsed = hydrated && ui.sidebarCollapsed;
  const project = useProjectStore((s) => s.project);
  const setSlot = useShellStore((s) => s.setSlot);
  const [unfolded, setUnfolded] = useState(true);
  const [mobileCard, setMobileCard] = useState(false);
  const closeMobileCard = useCallback(() => setMobileCard(false), []);

  // Width for the rest of the layout (fixed elements placed beside the sidebar).
  useEffect(() => {
    document.documentElement.dataset.sidebar = collapsed ? "collapsed" : "open";
  }, [collapsed]);

  const shots = project?.sequences.flatMap((s) => s.shots) ?? [];
  const toReview = shots.filter((s) => s.status === "to_review").length;
  const subs: Record<string, Sub[]> = {
    "/storyboard": [
      {
        id: "plans",
        label: "Plans",
        count: shots.length,
        color: DOT.violet,
        active: ui.storyboardTab === "plans",
        onPick: () => ui.setStoryboardTab("plans"),
      },
      {
        id: "bible",
        label: "Bible",
        count: project?.references.filter((r) => r.scope === "bible").length ?? 0,
        color: DOT.pink,
        active: ui.storyboardTab === "bible",
        onPick: () => ui.setStoryboardTab("bible"),
      },
    ],
    "/canvas": [
      { id: "nodes", label: "Nodes", color: DOT.violet, active: ui.canvasTab === "nodes", onPick: () => ui.setCanvasTab("nodes") },
      { id: "models", label: "Modèles", color: DOT.pink, active: ui.canvasTab === "models", onPick: () => ui.setCanvasTab("models") },
    ],
  };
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

      {/* Menu: the views. */}
      <nav className="shrink-0 px-3 pt-5 pb-3">
        <SectionLabel collapsed={collapsed}>Menu</SectionLabel>
        <ul className="space-y-1">
          {VIEWS.map((v) => {
            const active = pathname.startsWith(v.href);
            const children = active ? subs[v.href] : undefined;
            const badge = badges[v.href];
            return (
              <li key={v.href}>
                <Row
                  collapsed={collapsed}
                  href={v.href}
                  icon={v.icon}
                  label={v.label}
                  active={active}
                  badge={badge && badge.n > 0 ? badge : undefined}
                  unfolded={children ? unfolded : undefined}
                  onToggle={() => setUnfolded((u) => !u)}
                />
                {children && unfolded && (
                  <ul className="mt-1 space-y-0.5">
                    {children.map((s) => (
                      <li key={s.id}>
                        <SubRow
                          sub={s}
                          collapsed={collapsed}
                          onPick={() => {
                            s.onPick();
                            // Reduced: the section shows once the sidebar is open again.
                            if (collapsed) ui.setSidebarCollapsed(false);
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      {/* The open view's own content (portalled here by SidePanel). Hidden on the rail. */}
      <div ref={setSlot} className={cn("flex min-h-0 flex-1 flex-col border-t empty:border-t-0", collapsed && "hidden")} />
      {collapsed && <div className="flex-1" />}

      {/* Other. */}
      <div className="relative shrink-0 border-t px-3 pt-4 pb-4">
        <SectionLabel collapsed={collapsed}>Autre</SectionLabel>
        <Row collapsed={collapsed} icon={Smartphone} label="Sur mobile" active={mobileCard} onClick={() => setMobileCard((o) => !o)} />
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
      className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-y-1/2 rounded-xl bg-white px-3 py-1.5 text-[13px] whitespace-nowrap text-black opacity-0 shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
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
  badge,
  unfolded,
  onToggle,
  onClick,
}: {
  collapsed: boolean;
  href?: string;
  icon: Icon;
  label: string;
  active: boolean;
  badge?: { n: number; title: string };
  /** Defined when the row has sections: whether they show. */
  unfolded?: boolean;
  onToggle?: () => void;
  onClick?: () => void;
}) {
  const cls = cn(
    "group relative flex h-10 items-center rounded-xl text-[13px] transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring",
    collapsed ? "mx-auto w-11 justify-center" : "w-full gap-3 px-3",
    active ? "bg-surface-2 text-foreground" : "text-muted-foreground hover:text-foreground",
    collapsed && !active && "hover:ring-1 hover:ring-border",
    !collapsed && !active && "hover:bg-surface-2/50",
  );
  const body = (
    <>
      <I className="size-[18px] shrink-0" />
      {collapsed ? (
        <>
          <Bubble>{label}</Bubble>
          {badge && <Badge {...badge} className="absolute top-1/2 left-[calc(100%+10px)] -translate-y-1/2" />}
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-left">{label}</span>
          {badge && <Badge {...badge} />}
          {unfolded !== undefined &&
            (unfolded ? <ChevronUp className="size-3.5 text-muted-foreground" /> : <ChevronDown className="size-3.5 text-muted-foreground" />)}
        </>
      )}
    </>
  );
  // The open view: a click folds or unfolds its sections.
  if (href && !(active && onToggle)) {
    return (
      <Link href={href} className={cls} aria-current={active ? "page" : undefined}>
        {body}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={cls}
      onClick={active && onToggle ? onToggle : onClick}
      aria-current={href && active ? "page" : undefined}
      aria-expanded={unfolded}
    >
      {body}
    </button>
  );
}

function SubRow({ sub, collapsed, onPick }: { sub: Sub; collapsed: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={sub.active}
      className={cn(
        "group relative flex items-center rounded-xl text-[13px] transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring",
        collapsed ? "mx-auto size-9 justify-center hover:ring-1 hover:ring-border" : "h-9 w-full gap-3.5 pr-3 pl-[44px]",
        sub.active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
        collapsed && sub.active && "ring-1 ring-border",
      )}
    >
      <span className={cn("size-2 shrink-0 rounded-full", !sub.active && "opacity-60")} style={{ background: sub.color }} />
      {collapsed ? (
        <Bubble>{sub.label}</Bubble>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-left">{sub.label}</span>
          {sub.count !== undefined && <span className="font-mono text-[11px] text-muted-foreground">{sub.count}</span>}
        </>
      )}
    </button>
  );
}
