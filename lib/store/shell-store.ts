"use client";

import { create } from "zustand";

/**
 * Where the desktop context panel takes each view's own content (brief, plans and
 * bible, nodes and models): pages portal into this element, so their state stays
 * theirs. `panels` counts the views writing there (none: the panel folds away).
 */
export const useShellStore = create<{
  slot: HTMLElement | null;
  setSlot: (el: HTMLElement | null) => void;
  panels: number;
  addPanel: () => () => void;
}>()((set) => ({
  slot: null,
  setSlot: (slot) => set({ slot }),
  panels: 0,
  addPanel: () => {
    set((s) => ({ panels: s.panels + 1 }));
    return () => set((s) => ({ panels: s.panels - 1 }));
  },
}));
