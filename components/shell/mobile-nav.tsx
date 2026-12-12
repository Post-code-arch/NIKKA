"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, Grid2x2, LayoutGrid, Type } from "@/components/icons";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/projects", label: "Projets", icon: LayoutGrid },
  { href: "/brief", label: "Brief", icon: Type },
  { href: "/storyboard", label: "Storyboard", icon: Clapperboard },
  { href: "/canvas", label: "Canvas", icon: Grid2x2 },
] as const;

/**
 * Phone: the views in a floating capsule at the bottom (as in the Claude phone
 * app): translucent blurred glass, detached from the edges, the current view
 * in a lighter pill.
 */
export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden"
      aria-label="Vues"
    >
      <div className="pointer-events-auto grid w-full max-w-md grid-cols-4 gap-1 rounded-full border border-white/10 bg-surface/70 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl backdrop-saturate-150">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] transition-colors",
                active ? "bg-foreground/12 text-foreground" : "text-muted-foreground active:bg-foreground/8",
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
