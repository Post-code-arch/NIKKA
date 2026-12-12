"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Eye, Loader2, Plus, Search, X } from "@/components/icons";
import type { CatalogItem } from "@/app/api/models/catalog/route";
import { Modal } from "@/components/bible/reference-detail";
import { api } from "@/lib/store/api";
import { cn } from "@/lib/utils";

type Llm = { id: string; label: string; inputUsdPerM: number; outputUsdPerM: number };

/** What we measured on a real brief (shown to help choose). */
const NOTES: Record<string, string> = {
  "google/gemini-3.5-flash-lite": "rapide · lit les images",
  "deepseek-ai/deepseek-v4-flash": "lent (réfléchit avant de répondre)",
  "google/gemini-3.8-flash": "plus fin, ~2× plus lent",
};

/** Providers, in the order they are listed (the others follow, by name). */
const PROVIDERS: [string, string][] = [
  ["google", "Google · Gemini"],
  ["anthropic", "Anthropic · Claude"],
  ["openai", "OpenAI · GPT"],
  ["deepseek-ai", "DeepSeek"],
  ["qwen", "Qwen"],
  ["moonshotai", "Moonshot · Kimi"],
  ["xai", "xAI · Grok"],
  ["zai-org", "Z.ai · GLM"],
  ["bytedance", "ByteDance · Doubao"],
  ["xiaomi", "Xiaomi · MiMo"],
  ["tencent", "Tencent · Hunyuan"],
  ["amazon", "Amazon"],
];
const providerName = (org: string) => PROVIDERS.find(([o]) => o === org)?.[1] ?? org;
const providerRank = (org: string) => {
  const i = PROVIDERS.findIndex(([o]) => o === org);
  return i < 0 ? PROVIDERS.length : i;
};

const usd = (n: number) => `$${n < 1 ? n.toFixed(2).replace(/0$/, "") : n % 1 ? n.toFixed(2).replace(/0$/, "") : n}`;
const tokens = (n: number) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : `${Math.round(n / 1000)}k`);

/**
 * The LLM that digests the brief, chosen per project. The button shows the
 * current one; it opens the whole Atlas catalog of LLMs, by provider, with
 * their prices. Picking one not yet enabled enables it (free: nothing runs).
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
  const current = options.find((o) => o.id === value);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="press flex w-full items-center gap-2 rounded-md bg-surface px-2 py-1.5 text-left text-[11px] hover:bg-surface-2 disabled:opacity-50"
        title="LLM qui lit et digère le brief"
        aria-label="LLM de digestion du brief"
      >
        <span className="text-muted-foreground">LLM</span>
        <span className="min-w-0 flex-1 truncate">{current?.label ?? value ?? "aucun"}</span>
        {value && NOTES[value] && <span className="shrink-0 text-[10px] text-muted-foreground">{NOTES[value]}</span>}
        <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
      </button>
      {open && <LlmCatalog value={value} options={options} onPick={onPick} onClose={() => setOpen(false)} />}
    </>
  );
}

function LlmCatalog({ value, options, onPick, onClose }: { value: string | null; options: Llm[]; onPick: (id: string) => Promise<void>; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [vision, setVision] = useState(false);
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api<{ items: CatalogItem[] }>("/api/models/catalog?kind=llm")
      .then((r) => setItems(r.items))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const enabled = useMemo(() => new Set(options.map((o) => o.id)), [options]);
  const query = q.trim().toLowerCase();
  const match = (id: string, label: string, org = id.split("/")[0]) => !query || `${id} ${label} ${providerName(org)}`.toLowerCase().includes(query);
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items]);

  const groups = useMemo(() => {
    const out = new Map<string, CatalogItem[]>();
    for (const i of items ?? []) {
      if (enabled.has(i.id) || !match(i.id, i.label, i.org) || (vision && !i.llm?.vision)) continue;
      out.set(i.org, [...(out.get(i.org) ?? []), i]);
    }
    return [...out.entries()].sort(([a], [b]) => providerRank(a) - providerRank(b) || a.localeCompare(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- match depends on query only
  }, [items, enabled, query, vision]);
  const mine = options.filter((o) => match(o.id, o.label) && (!vision || !items || byId.get(o.id)?.llm?.vision !== false));
  const total = (items?.length ?? 0) + options.filter((o) => !byId.has(o.id)).length;

  const pick = async (id: string, needsEnable: boolean) => {
    setBusy(id);
    setError(null);
    try {
      if (needsEnable) await api("/api/models/enable", { body: { id } });
      await onPick(id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const row = (id: string, label: string, meta: { inPerM: number; outPerM: number; vision?: boolean; context?: number | null }, isEnabled: boolean) => (
    <button
      key={id}
      type="button"
      disabled={!!busy}
      onClick={() => void pick(id, !isEnabled)}
      className={cn(
        "press flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-2 disabled:opacity-60",
        id === value && "bg-surface-2 ring-1 ring-white/10",
      )}
      title={isEnabled ? "Utiliser pour ce brief" : "Activer et utiliser pour ce brief"}
    >
      <span className="mt-0.5 grid size-3.5 shrink-0 place-items-center">
        {busy === id ? <Loader2 className="size-3 animate-spin" /> : id === value ? <Check className="size-3" /> : !isEnabled ? <Plus className="size-3 text-muted-foreground" /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px]">{label}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
          <span className="font-mono">
            {usd(meta.inPerM)} / {usd(meta.outPerM)}
          </span>
          {meta.vision && (
            <span className="flex items-center gap-1" title="Lit aussi les images">
              <Eye className="size-3" /> images
            </span>
          )}
          {meta.context ? <span>{tokens(meta.context)} tokens</span> : null}
          {NOTES[id] && <span className="text-foreground/70">{NOTES[id]}</span>}
        </span>
      </span>
    </button>
  );

  return (
    <Modal onClose={onClose} wide>
      <div className="-mx-4 -mt-4 flex max-h-[80vh] flex-col">
        <header className="border-b px-4 pt-4 pb-3">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-medium">LLM du brief</h2>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Il lit ton brief et propose idée, concept, traitement, découpage. Le choix vaut pour ce projet. Prix par million de tokens (entrée / sortie) ; un
                LLM pas encore activé l&apos;est au clic, sans rien lancer.
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Fermer" className="press grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-surface-2 hover:text-foreground">
              <X className="size-3.5" />
            </button>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <label className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg bg-surface-2/70 px-2.5">
              <Search className="size-3 text-muted-foreground" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Chercher (claude, gpt, gemini, qwen, kimi…)"
                className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-muted-foreground/60"
              />
            </label>
            <button
              type="button"
              onClick={() => setVision((v) => !v)}
              aria-pressed={vision}
              className={cn("press flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px]", vision ? "bg-foreground text-background" : "bg-surface-2/70 text-muted-foreground hover:text-foreground")}
            >
              <Eye className="size-3" /> Lit les images
            </button>
            {items && <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{total} LLM</span>}
          </div>
          {error && <p className="mt-2 rounded-md bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">{error}</p>}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-4">
          {mine.length > 0 && (
            <Section title="Activés">
              {mine.map((o) => {
                const c = byId.get(o.id)?.llm;
                return row(o.id, o.label, { inPerM: o.inputUsdPerM, outPerM: o.outputUsdPerM, vision: c?.vision, context: c?.context }, true);
              })}
            </Section>
          )}
          {items === null && !error ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[11px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Catalogue Atlas…
            </div>
          ) : (
            groups.map(([org, list]) => (
              <Section key={org} title={providerName(org)} count={list.length}>
                {list.map((i) => row(i.id, i.label, i.llm ?? { inPerM: 0, outPerM: i.usd ?? 0 }, false))}
              </Section>
            ))
          )}
          {items && groups.length === 0 && mine.length === 0 && <p className="py-8 text-center text-[11px] text-muted-foreground">Aucun LLM pour « {q} ».</p>}
        </div>
      </div>
    </Modal>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="mb-4">
      <h3 className="mb-1 flex items-baseline gap-2 px-2.5 text-[12px] text-muted-foreground/80">
        {title}
        {count !== undefined && <span className="font-mono text-[10px]">{count}</span>}
      </h3>
      <div className="grid gap-0.5 sm:grid-cols-2">{children}</div>
    </section>
  );
}
