"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { Icon } from "@/components/icons";
import { useIsMobile } from "@/lib/hooks/use-mobile";
import { useShellStore } from "@/lib/store/shell-store";
import { cn } from "@/lib/utils";

/**
 * Design rule (desktop): three layers side by side. The rail (the three views), the
 * context panel (the open view's own content), the view itself. Brief: the brief.
 * Canvas: nodes or models. Storyboard: plans or bible (SideNav). A view writes that
 * content in a SidePanel, which lands in the context panel (its state stays in the
 * view); a view without one has no panel. Phones: hidden ("hidden"), or shown as a
 * card in the page flow ("card").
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
  const addPanel = useShellStore((s) => s.addPanel);
  const portalled = !isMobile && !!slot;
  useEffect(() => (portalled ? addPanel() : undefined), [portalled, addPanel]);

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

/** Section title inside the panel: plain, quiet, sentence case. */
export function SideLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("px-3 pb-1.5 text-[12px] text-muted-foreground/70", className)}>{children}</div>;
}

/** Camera viewfinder corners around the framed row (the current section). */
export function Viewfinder({ className }: { className?: string }) {
  const arm = "absolute size-[11px] border-white/90";
  return (
    <span aria-hidden className={cn("pointer-events-none absolute -inset-1.5", className)}>
      <span className={cn(arm, "top-0 left-0 border-t-[1.5px] border-l-[1.5px]")} />
      <span className={cn(arm, "top-0 right-0 border-t-[1.5px] border-r-[1.5px]")} />
      <span className={cn(arm, "bottom-0 left-0 border-b-[1.5px] border-l-[1.5px]")} />
      <span className={cn(arm, "right-0 bottom-0 border-r-[1.5px] border-b-[1.5px]")} />
    </span>
  );
}

const ROW = 40; // px, row height
const GAP = 2; // px, between rows

/**
 * The sections of a view's panel (Plans / Bible, Nodes / Modèles), one row each with
 * its count. The current one is framed (raised, viewfinder corners); the frame slides.
 */
export function SideNav<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { id: T; label: string; icon: Icon; count?: number }[];
  value: T;
  onChange: (t: T) => void;
}) {
  const current = items.findIndex((t) => t.id === value);
  return (
    <div className="relative mx-3 mb-4 flex flex-col" style={{ gap: GAP }} role="tablist">
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 rounded-lg bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_24px_rgba(0,0,0,0.45)] transition-[transform,opacity] duration-300 ease-[var(--ease-out)]",
          current < 0 && "opacity-0",
        )}
        style={{ height: ROW, transform: `translateY(${Math.max(current, 0) * (ROW + GAP)}px)` }}
      >
        <Viewfinder />
      </span>
      {items.map(({ id, label, icon: I, count }) => {
        const on = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(id)}
            style={{ height: ROW }}
            className={cn(
              "press relative flex items-center gap-3 rounded-lg px-3 text-[13px] outline-none focus-visible:ring-1 focus-visible:ring-ring",
              on ? "text-foreground" : "text-muted-foreground hover:bg-white/[0.03] hover:text-foreground",
            )}
          >
            <I className="size-[17px] shrink-0" />
            <span className="min-w-0 flex-1 truncate text-left">{label}</span>
            {count !== undefined && (
              <span className={cn("grid h-5 min-w-5 place-items-center rounded-md px-1 font-mono text-[10px]", on ? "bg-white/10 text-foreground" : "bg-white/[0.05]")}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
