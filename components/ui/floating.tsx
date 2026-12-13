"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const MARGIN = 8; // from the window's edges
const GAP = 6; // from the trigger

/**
 * A menu anchored to its trigger, drawn above everything (portal into the
 * body): never clipped by a scrolling or rounded parent (the view sheet),
 * never under a neighbouring panel. Opens under the trigger, lined up with its
 * `align` edge, above it when there is more room there, and always inside the
 * window. Follows the trigger while open (scrolling, canvas pan and zoom).
 * Closes on a click outside the trigger and the menu, or on Escape.
 */
export function Floating({
  anchor,
  align = "start",
  onClose,
  className,
  children,
}: {
  anchor: RefObject<HTMLElement | null>;
  align?: "start" | "end";
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number; above: boolean } | null>(null);

  useLayoutEffect(() => {
    let frame = 0;
    let last = "";
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const el = ref.current;
      if (a && el) {
        const w = el.offsetWidth;
        const h = el.scrollHeight;
        const below = window.innerHeight - a.bottom - GAP - MARGIN;
        const above = a.top - GAP - MARGIN;
        const up = h > below && above > below;
        const maxHeight = Math.max(120, up ? above : below);
        // The asked edge, else the other one if that one fits, then kept inside.
        const start = a.left;
        const end = a.right - w;
        const fits = (x: number) => x >= MARGIN && x + w <= window.innerWidth - MARGIN;
        const x = align === "end" ? (fits(end) || !fits(start) ? end : start) : fits(start) || !fits(end) ? start : end;
        const left = Math.max(MARGIN, Math.min(x, window.innerWidth - w - MARGIN));
        const top = up ? a.top - GAP - Math.min(h, maxHeight) : a.bottom + GAP;
        const key = `${left}|${top}|${maxHeight}|${up}`;
        if (key !== last) {
          last = key;
          setPos({ left, top, maxHeight, above: up });
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [anchor, align]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={ref}
      className={cn("island animate-pop fixed z-[100] overflow-y-auto", className)}
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        maxHeight: pos?.maxHeight,
        visibility: pos ? "visible" : "hidden",
        transformOrigin: pos?.above ? "bottom" : "top",
        background: "var(--surface)",
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
