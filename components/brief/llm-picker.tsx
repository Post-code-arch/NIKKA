"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Plus, Search } from "@/components/icons";
import { api } from "@/lib/store/api";
import { cn } from "@/lib/utils";

type Llm = { id: string; label: string; inputUsdPerM: number; outputUsdPerM: number };
type CatalogItem = { id: string; label: string; usd: number | null; enabled: boolean };

/** What we measured on a real brief (shown to help choose). */
const NOTES: Record<string, string> = {
  "google/gemini-3.5-flash-lite": "rapide · lit les images",
  "deepseek-ai/deepseek-v4-flash": "lent (réfléchit avant de répondre)",
  "google/gemini-3.8-flash": "plus fin, ~2× plus lent",
};

const perM = (m: Llm) => `$${m.inputUsdPerM} / $${m.outputUsdPerM} par M tokens`;

/**
 * The LLM that digests the brief, chosen per project: the enabled ones, plus a
 * search in the Atlas catalog to enable another one.
 */
export function LlmPicker({
  value,
  options,
  disabled,
  onPick,
}: {
  value: string | null;
  options: Llm[];
  disabled: boolean;
  onPick: (id: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.id === value);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  // Catalog search (debounced), only once the user types.
  useEffect(() => {
    if (!open || q.trim().length < 2) return;
    const t = setTimeout(() => {
      void api<{ items: CatalogItem[] }>(`/api/models/catalog?kind=llm&q=${encodeURIComponent(q.trim())}`).then((r) => setCatalog(r.items.filter((i) => !i.enabled)));
    }, 300);
    return () => clearTimeout(t);
  }, [open, q]);

  const shown = options.filter((o) => !q.trim() || `${o.id} ${o.label}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-md bg-surface px-2 py-1.5 text-left text-[11px] hover:bg-surface-2 disabled:opacity-50"
        title="LLM qui lit et digère le brief"
        aria-label="LLM de digestion du brief"
      >
        <span className="text-muted-foreground">LLM</span>
        <span className="min-w-0 flex-1 truncate">{current?.label ?? value ?? "aucun"}</span>
        {value && NOTES[value] && <span className="shrink-0 text-[10px] text-muted-foreground">{NOTES[value]}</span>}
        <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <div className="island animate-pop absolute inset-x-0 bottom-full z-30 mb-1 max-h-80 overflow-y-auto p-1.5">
          <label className="mb-1 flex items-center gap-1.5 rounded-md bg-surface px-2">
            <Search className="size-3 text-muted-foreground" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Chercher un LLM (gemini, claude, qwen…)"
              className="h-7 min-w-0 flex-1 bg-transparent text-[11px] outline-none"
            />
          </label>
          {shown.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => void onPick(o.id).then(() => setOpen(false))}
              className={cn("flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-2", o.id === value && "bg-surface-2")}
            >
              <Check className={cn("mt-0.5 size-3 shrink-0", o.id === value ? "opacity-100" : "opacity-0")} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px]">{o.label}</span>
                <span className="block text-[10px] text-muted-foreground">
                  {NOTES[o.id] ? `${NOTES[o.id]} · ` : ""}
                  {perM(o)}
                </span>
              </span>
            </button>
          ))}
          {q.trim().length >= 2 && (
            <div className="mt-1 border-t pt-1">
              <div className="px-2 py-1 text-[10px] text-muted-foreground">Catalogue Atlas</div>
              {catalog === null ? (
                <Loader2 className="mx-auto my-2 size-3 animate-spin text-muted-foreground" />
              ) : catalog.length === 0 ? (
                <div className="px-2 py-1 text-[10px] text-muted-foreground">Rien d&apos;autre à activer pour « {q} »</div>
              ) : (
                catalog.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!!adding}
                    onClick={async () => {
                      setAdding(c.id);
                      try {
                        await api("/api/models/enable", { body: { id: c.id } });
                        await onPick(c.id);
                        setOpen(false);
                      } finally {
                        setAdding(null);
                      }
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-2"
                    title="Activer et utiliser pour ce brief"
                  >
                    {adding === c.id ? <Loader2 className="size-3 animate-spin" /> : <Plus className="size-3" />}
                    <span className="min-w-0 flex-1 truncate text-[11px]">{c.label}</span>
                    {c.usd !== null && <span className="shrink-0 text-[10px] text-muted-foreground">${c.usd}/M sortie</span>}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
