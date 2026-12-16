import { handle, json } from "@/lib/api/http";
import { isMockMode } from "@/lib/atlas/config";
import { getModelInputSchema, listModels, unitPrice } from "@/lib/atlas/catalog";
import type { CatalogModel } from "@/lib/atlas/schemas";
import { classify, describe, entryFromDescriptor } from "@/lib/models/catalog-adapter";
import { availableLlms, availableModels } from "@/lib/models/registry";

export interface ModelCaps {
  refs?: number;
  videoRefs?: number;
  negative?: boolean;
  startEnd?: boolean;
  seed?: boolean;
}

export interface CatalogItem {
  id: string;
  label: string;
  org: string;
  kind: string;
  usd: number | null;
  unit: string | null;
  enabled: boolean;
  tags: string[];
  /** From the model's schema; null when NIKKA cannot drive it. */
  caps: ModelCaps | null;
  incompatible?: string;
  /** LLMs only: prices per million tokens, reads images, context (tokens). */
  llm?: { inPerM: number; outPerM: number; vision: boolean; context: number | null };
}

/** Capabilities read from each schema, cached for the server's lifetime. */
const capsCache = new Map<string, { caps: ModelCaps | null; incompatible?: string }>();

async function capsOf(m: CatalogModel) {
  const hit = capsCache.get(m.model);
  if (hit) return hit;
  let out: { caps: ModelCaps | null; incompatible?: string };
  try {
    const e = entryFromDescriptor(describe(m, await getModelInputSchema(m), unitPrice(m)));
    out = {
      caps: { refs: e.maxReferenceImages, videoRefs: e.maxReferenceVideos, negative: e.supportsNegativePrompt, startEnd: e.supportsStartEndFrames, seed: e.supportsSeed },
    };
  } catch (err) {
    out = { caps: null, incompatible: err instanceof Error ? err.message : String(err) };
  }
  capsCache.set(m.model, out);
  return out;
}

/**
 * Search the Atlas catalog for one or several kinds (t2i, i2i, t2v, i2v, llm).
 * LLMs alone come whole (no schema to read, ~120 entries): the brief lists them all.
 * "Text" models that answer with images (GPT Image, Gemini … Image) are not LLMs here.
 */
export const GET = handle(async (req: Request) => {
  const params = new URL(req.url).searchParams;
  const kinds = (params.get("kind") ?? "").split(",").filter(Boolean);
  const q = (params.get("q") ?? "").trim().toLowerCase();
  if (isMockMode()) return json({ mock: true, items: [] as CatalogItem[] });
  const enabled = new Set([...availableModels().map((m) => m.id), ...availableLlms().map((m) => m.id)]);
  const llmsOnly = kinds.length === 1 && kinds[0] === "llm";
  const found = (await listModels())
    .filter((m) => kinds.includes(classify(m) ?? ""))
    .filter((m) => !(classify(m) === "llm" && /image/.test(m.model)))
    .filter((m) => !q || `${m.model} ${m.displayName ?? ""}`.toLowerCase().includes(q))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
    .slice(0, llmsOnly ? 500 : 40);
  const items = await Promise.all(
    found.map(async (m): Promise<CatalogItem> => {
      const kind = classify(m)!;
      const llm = kind === "llm" ? ((m.price?.actual ?? m.price?.origin) as { output_price?: string } | undefined) : undefined;
      const base = llm ? { usd: Number(llm.output_price ?? NaN), unit: "M tokens (sortie)" } : unitPrice(m);
      // Voices are billed per 1,000 characters (the catalog often gives no unit).
      const price = kind === "tts" && base ? { ...base, unit: "kchar" } : base;
      const caps = kind === "llm" ? { caps: {} } : await capsOf(m);
      const side = (m.price?.actual ?? m.price?.origin ?? {}) as { input_price?: string; output_price?: string };
      return {
        id: m.model,
        label: m.displayName || m.model,
        org: m.model.split("/")[0],
        kind,
        usd: price && Number.isFinite(price.usd) ? price.usd : null,
        unit: price?.unit ?? null,
        enabled: enabled.has(m.model),
        tags: (m.tags ?? []).slice(0, 3),
        ...caps,
        ...(kind === "llm"
          ? {
              llm: {
                inPerM: Number(side.input_price ?? 0) || 0,
                outPerM: Number(side.output_price ?? 0) || 0,
                vision: (m.input_modalities ?? []).includes("image"),
                context: m.contextLength ?? null,
              },
            }
          : {}),
      };
    }),
  );
  return json({ mock: false, items });
});
