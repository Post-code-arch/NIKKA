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

/** Phone: the views as a tab bar at the bottom of the screen. */
export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      aria-label="Vues"
    >
      <div className="grid grid-cols-4">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn("flex flex-col items-center gap-1 py-2 text-[10px]", active ? "text-foreground" : "text-muted-foreground")}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="size-5" />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
