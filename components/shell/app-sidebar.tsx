"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CircleDot, LayoutPanelLeft, NodeChain, NodeLoop, Plug, Quatrefoil, Smartphone, type Icon } from "@/components/icons";
import { ClaudeAccessCard } from "@/components/projects/claude-access";
import { MobileAccessCard } from "@/components/projects/mobile-access";
import { useProjectStore } from "@/lib/store/project-store";
import { useShellStore } from "@/lib/store/shell-store";
import { useUiStore } from "@/lib/store/ui-store";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

/** The three views, one icon each in the rail. */
const VIEWS: { href: string; label: string; icon: Icon }[] = [
  { href: "/brief", label: "Brief", icon: CircleDot },
  { href: "/storyboard", label: "Storyboard", icon: NodeChain },
  { href: "/canvas", label: "Canvas", icon: NodeLoop },
];

const ITEM = 40; // px, rail button
const GAP = 6; // px, between rail buttons

const noop = () => () => {};
/** False on the server and during hydration: the persisted state only applies after. */
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

/**
 * Desktop navigation, in layers. Layer 1, the rail: the emblem, the three views,
 * the projects, the phone. Layer 2, the context panel: the open view's name and its
 * own content (brief, plans or bible, nodes or models), which the view writes there
 * with a SidePanel. Layer 3 is the view itself (see the views layout). The panel
 * folds away on demand, and on pages that have nothing to put in it. Phones use the
 * bottom tab bar instead.
 */
export function AppSidebar() {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const ui = useUiStore();
  const project = useProjectStore((s) => s.project);
  const { setSlot, panels } = useShellStore();
  const [mobileCard, setMobileCard] = useState(false);
  const closeMobileCard = useCallback(() => setMobileCard(false), []);
  const [claudeCard, setClaudeCard] = useState(false);
  const closeClaudeCard = useCallback(() => setClaudeCard(false), []);

  const closed = hydrated && ui.sidebarCollapsed;
  const shown = panels > 0 && !closed;
  // Width of the rail + panel, for what is placed beside them (fixed elements).
  useEffect(() => {
    document.documentElement.dataset.sidebar = shown ? "open" : "collapsed";
  }, [shown]);

  const current = VIEWS.findIndex((v) => pathname.startsWith(v.href));
  const view = VIEWS[current];
  const toReview = project?.sequences.reduce((n, s) => n + s.shots.filter((sh) => sh.status === "to_review").length, 0) ?? 0;

  return (
    <div className="relative z-50 flex h-full shrink-0 max-md:hidden">
      {/* Layer 1: the rail. */}
      <nav aria-label="Vues" className="flex w-16 flex-col items-center pb-3">
        <Link href="/storyboard" className="mt-2 grid h-14 place-items-center" title={`NIKKA · version ${process.env.NEXT_PUBLIC_NIKKA_VERSION ?? "dev"}`}>
          <Logo className="size-7" />
        </Link>

        <ul className="relative mt-2 flex flex-col" style={{ gap: GAP }}>
          {/* The open view's square slides from icon to icon. */}
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute top-0 left-0 rounded-xl bg-surface-3/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] transition-[transform,opacity] duration-300 ease-[var(--ease-out)]",
              current < 0 && "opacity-0",
            )}
            style={{ width: ITEM, height: ITEM, transform: `translateY(${Math.max(current, 0) * (ITEM + GAP)}px)` }}
          />
          {VIEWS.map((v, i) => (
            <li key={v.href}>
              <RailItem
                href={v.href}
                icon={v.icon}
                label={v.label}
                active={i === current}
                pill={false}
                badge={v.href === "/storyboard" && toReview > 0 ? { n: toReview, title: `${toReview} plan${toReview > 1 ? "s" : ""} à valider` } : undefined}
                // The open view's icon also brings a folded panel back.
                onClick={i === current && closed ? () => ui.setSidebarCollapsed(false) : undefined}
              />
            </li>
          ))}
        </ul>

        <span aria-hidden className="my-4 h-px w-6 bg-border" />
        <RailItem href="/projects" icon={Quatrefoil} label="Projets" active={pathname.startsWith("/projects")} />

        <div className="flex-1" />
        <div className="relative flex flex-col" style={{ gap: GAP }}>
          {panels > 0 && closed && (
            <RailItem icon={LayoutPanelLeft} label="Afficher le panneau" active={false} onClick={() => ui.setSidebarCollapsed(false)} />
          )}
          <RailItem icon={Plug} label="Piloter avec Claude" active={claudeCard} onClick={() => setClaudeCard((o) => !o)} />
          <RailItem icon={Smartphone} label="Sur mobile" active={mobileCard} onClick={() => setMobileCard((o) => !o)} />
          {mobileCard && <MobileAccessCard onClose={closeMobileCard} className="absolute bottom-0 left-full z-50 ml-3" />}
          {claudeCard && <ClaudeAccessCard onClose={closeClaudeCard} className="absolute bottom-0 left-full z-50 ml-3" />}
        </div>
      </nav>

      {/* Layer 2: the context panel. Its slot stays mounted, even folded, for the views' portals. */}
      <aside
        aria-label={view ? `${view.label} : panneau` : "Panneau"}
        aria-hidden={!shown}
        className={cn(
          "context-panel flex h-full flex-col overflow-hidden transition-[width,opacity] duration-200 ease-[var(--ease-out)]",
          shown ? "w-[var(--panel-w)] opacity-100" : "pointer-events-none w-0 opacity-0",
        )}
      >
        <div className="flex w-[var(--panel-w)] min-h-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
            {view && (
              <span className="flex h-9 min-w-0 items-center gap-2 rounded-xl bg-surface-2 px-3 text-[13px]">
                <view.icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{view.label}</span>
              </span>
            )}
            <span className="flex-1" />
            <button
              type="button"
              onClick={() => ui.setSidebarCollapsed(true)}
              aria-label="Masquer le panneau"
              title="Masquer le panneau"
              className="press grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground"
            >
              <LayoutPanelLeft className="size-4" />
            </button>
          </header>
          <div ref={setSlot} className="flex min-h-0 flex-1 flex-col pt-4" />
        </div>
      </aside>
    </div>
  );
}

/** Label in a white bubble beside the rail. */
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

function RailItem({
  href,
  icon: I,
  label,
  active,
  pill = true,
  badge,
  onClick,
}: {
  href?: string;
  icon: Icon;
  label: string;
  active: boolean;
  /** Draw the active square (false: the sliding square behind the views does it). */
  pill?: boolean;
  badge?: { n: number; title: string };
  onClick?: () => void;
}) {
  const cls = cn(
    "press group relative grid place-items-center rounded-xl outline-none focus-visible:ring-1 focus-visible:ring-ring",
    active ? "text-foreground" : "text-muted-foreground hover:bg-white/[0.05] hover:text-foreground",
    active && pill && "bg-surface-3/80",
  );
  const body = (
    <>
      <I className="size-[19px]" />
      <Bubble>{label}</Bubble>
      {badge && (
        <span
          key={badge.n}
          title={badge.title}
          className="animate-badge absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-foreground px-1 text-[9px] font-medium text-background ring-2 ring-[var(--layer-0)]"
        >
          {badge.n}
        </span>
      )}
    </>
  );
  const style = { width: ITEM, height: ITEM };
  return href ? (
    <Link href={href} className={cls} style={style} aria-label={label} aria-current={active ? "page" : undefined} onClick={onClick}>
      {body}
    </Link>
  ) : (
    <button type="button" className={cls} style={style} aria-label={label} onClick={onClick} aria-pressed={active}>
      {body}
    </button>
  );
}
