"use client";

import { cn } from "@/lib/utils";

/**
 * Design rule (desktop): every working view has the same permanent side panel,
 * flush with the left edge and full height under the top bar, always open.
 * Brief: the brief. Canvas: nodes and models. Storyboard: bible and plan list.
 * Phones: hidden ("hidden"), or shown as a card in the page flow ("card").
 */
export const SIDE_PANEL_WIDTH = 320;

export function SidePanel({
  label,
  mobile = "hidden",
  className,
  children,
}: {
  label: string;
  mobile?: "hidden" | "card";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <aside
      aria-label={label}
      className={cn(
        "side-panel flex min-h-0 w-[320px] shrink-0 flex-col",
        mobile === "hidden" ? "max-md:hidden" : "max-md:island max-md:w-full max-md:shrink max-md:border",
        className,
      )}
    >
      {children}
    </aside>
  );
}

/** Tabs at the top of the side panel. */
export function SideTabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="flex items-center gap-1 border-b p-1.5" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn("h-7 flex-1 rounded-md text-xs", value === t.id ? "bg-surface-2 text-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
