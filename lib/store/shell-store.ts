"use client";

import { create } from "zustand";

/**
 * Where the desktop sidebar takes each view's own content (brief, plans and bible,
 * nodes and models): pages portal into this element, so their state stays theirs.
 */
export const useShellStore = create<{ slot: HTMLElement | null; setSlot: (el: HTMLElement | null) => void }>()((set) => ({
  slot: null,
  setSlot: (slot) => set({ slot }),
}));
