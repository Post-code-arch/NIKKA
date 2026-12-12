"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { CircleDot, NodeChain, NodeLoop, Quatrefoil, Upload, X } from "@/components/icons";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/projects", label: "Projets", icon: Quatrefoil },
  { href: "/brief", label: "Brief", icon: CircleDot },
  { href: "/storyboard", label: "Storyboard", icon: NodeChain },
  { href: "/canvas", label: "Canvas", icon: NodeLoop },
] as const;

const HINT_KEY = "nikka-home-hint";

const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};

/** In Safari (not yet on the home screen) and not dismissed. */
function hintVisible(): boolean {
  try {
    const nav = navigator as Navigator & { standalone?: boolean };
    const installed = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
    return !installed && localStorage.getItem(HINT_KEY) !== "1";
  } catch {
    return false;
  }
}

/** Opened in Safari: how to put NIKKA on the home screen, until dismissed. */
function HomeScreenHint() {
  const visible = useSyncExternalStore(subscribe, hintVisible, () => false);
  if (!visible) return null;
  return (
    <div className="island animate-sheet pointer-events-auto flex w-full max-w-md items-center gap-2.5 py-2 pr-1.5 pl-3 text-[11px]">
      <Upload className="size-4 shrink-0" />
      <p className="min-w-0 flex-1 text-muted-foreground">
        Pour l&apos;ouvrir comme une app : <span className="text-foreground">Partager → Sur l&apos;écran d&apos;accueil</span>.
      </p>
      <button
        type="button"
        aria-label="Masquer"
        className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground active:bg-foreground/8"
        onClick={() => {
          try {
            localStorage.setItem(HINT_KEY, "1");
          } catch {
            // Private browsing: hidden until the next visit only.
          }
          window.dispatchEvent(new Event("storage"));
        }}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

/**
 * Phone: the views in a floating capsule at the bottom (as in the Claude phone
 * app): translucent blurred glass, detached from the edges, the current view
 * in a lighter pill.
 */
export function MobileNav() {
  const pathname = usePathname();
  const current = TABS.findIndex((t) => pathname.startsWith(t.href));
  return (
    <nav
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center gap-2 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden"
      aria-label="Vues"
    >
      <HomeScreenHint />
      <div className="pointer-events-auto relative grid w-full max-w-md grid-cols-4 gap-1 rounded-full border border-white/10 bg-surface/70 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl backdrop-saturate-150">
        {/* The current view's pill slides from tab to tab (4 columns, 4 px gaps). */}
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 w-[calc((100%-24px)/4)] rounded-full bg-foreground/12 transition-[transform,opacity] duration-300 ease-[var(--ease-out)]",
            current < 0 && "opacity-0",
          )}
          style={{ transform: `translateX(calc(${Math.max(current, 0)} * (100% + 4px)))` }}
        />
        {TABS.map(({ href, label, icon: Icon }, i) => {
          const active = i === current;
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "press relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px]",
                active ? "text-foreground" : "text-muted-foreground",
              )}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="size-[22px]" />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
