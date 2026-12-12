"use client";

import { createPortal } from "react-dom";
import { useIsMobile } from "@/lib/hooks/use-mobile";
import { useShellStore } from "@/lib/store/shell-store";
import { cn } from "@/lib/utils";

/**
 * Design rule (desktop): one full-height sidebar on the left, the menu of the three
 * views at the top and, under it, the open view's own content. Brief: the brief.
 * Canvas: nodes or models. Storyboard: plans or bible (SideSwitch). A view writes
 * that content in a SidePanel, which lands in the sidebar (its state stays in the view).
 * Phones: hidden ("hidden"), or shown as a card in the page flow ("card").
 */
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
  const isMobile = useIsMobile();
  const slot = useShellStore((s) => s.slot);
  if (isMobile) {
    return mobile === "card" ? (
      <aside aria-label={label} className={cn("island flex w-full flex-col border", className)}>
        {children}
      </aside>
    ) : null;
  }
  if (!slot) return null;
  return createPortal(
    <section aria-label={label} className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {children}
    </section>,
    slot,
  );
}

/** Section title inside the sidebar, in the menu's style (small capitals). */
export function SideLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("px-3 pb-2 text-[10px] tracking-[0.16em] text-muted-foreground/70 uppercase", className)}>{children}</div>;
}

/** Two or three sections of a view's sidebar content, as small-capital tabs. */
export function SideSwitch<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (t: T) => void;
}) {
  return (
    <div className="flex items-center gap-5 px-3 pb-3" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "flex items-baseline gap-1.5 text-[10px] tracking-[0.16em] uppercase transition-colors",
            value === t.id ? "text-foreground" : "text-muted-foreground/60 hover:text-muted-foreground",
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="font-mono tracking-normal">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
