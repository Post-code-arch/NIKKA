import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { isMockMode } from "@/lib/atlas/config";
import { chat, type ChatContentPart } from "@/lib/atlas/llm";
import { availableLlms } from "@/lib/models/registry";
import { DEFAULT_LLM } from "@/lib/models/store";
import { DigestError } from "./llm";
import type { BriefImage, DigestState } from "./schemas";

/**
 * Images given with the brief (product shots, mood, a face, a logo). The LLM
 * reads them once at analysis; the extraction then links each entity to the
 * images that show it, and validating the treatment turns them into the
 * views of the bible references.
 */

const execFileAsync = promisify(execFile);

const CaptionsSchema = z.object({
  images: z.array(z.object({ index: z.number().int().positive(), subject: z.string(), description: z.string() })),
});

/** A JPEG at most 1024 px wide: enough to read a garment, ~4× fewer tokens than the original. */
async function asDataUrl(file: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "nikka-vision-"));
  const out = path.join(dir, "v.jpg");
  try {
    await execFileAsync(process.env.FFMPEG_PATH ?? "ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vf", "scale='min(1024,iw)':-2", "-frames:v", "1", "-q:v", "4", out,
    ]);
    return `data:image/jpeg;base64,${(await readFile(out)).toString("base64")}`;
  } catch {
    const ext = path.extname(file).slice(1).toLowerCase() || "png";
    return `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${(await readFile(file)).toString("base64")}`;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The LLM that reads images: the default one (Gemini Flash Lite) when enabled. */
function visionModel(): string | undefined {
  return availableLlms().find((m) => m.id === DEFAULT_LLM)?.id ?? (process.env.NIKKA_VISION_MODEL || undefined);
}

/** One short visual description per image (same order). */
export async function describeImages(images: BriefImage[], language: string): Promise<{ subject: string; description: string }[]> {
  if (!images.length) return [];
  if (isMockMode()) return images.map((im, i) => ({ subject: im.name ?? `image ${i + 1}`, description: `[mock] ${im.name ?? `image ${i + 1}`}` }));
  const model = visionModel();
  if (!model) throw new DigestError(`Pour lire les images du brief, active le LLM ${DEFAULT_LLM} (onglet Modèles du canvas)`, 400);
  const assets = getDb().select().from(schema.assets).where(inArray(schema.assets.id, images.map((i) => i.assetId))).all();
  const parts: ChatContentPart[] = [
    {
      type: "text",
      text:
        `Describe each image below (numbered in order, 1 to ${images.length}) for a film pre-production bible. ` +
        `For each: "subject" (what it shows, 2-5 words: e.g. "grey oversized sweatshirt", "logo", "male model full body") and ` +
        `"description" (precise visual facts reusable in an image prompt: colours, materials, cut, details, text/logos, light; no story). ` +
        `Write in ${language}. Reply with JSON {"images":[{"index":1,"subject":"","description":""}]}.`,
    },
  ];
  for (const im of images) {
    const a = assets.find((x) => x.id === im.assetId);
    if (a) parts.push({ type: "image_url", image_url: { url: await asDataUrl(path.resolve(a.path)) } });
  }
  const res = await chat([{ role: "user", content: parts }], { json: true, model, temperature: 0.2 });
  const parsed = CaptionsSchema.safeParse(JSON.parse(res.text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "")));
  if (!parsed.success) throw new DigestError("Description des images illisible : réessaie l'analyse");
  return images.map((_, i) => {
    const c = parsed.data.images.find((x) => x.index === i + 1) ?? parsed.data.images[i];
    return { subject: c?.subject ?? "", description: c?.description ?? "" };
  });
}

/** What the text tasks see of the images: a numbered list of their descriptions. */
export function imagesBlock(state: DigestState): string {
  const imgs = state.images ?? [];
  if (!imgs.length) return "";
  const lines = imgs.map((im, i) => `[${i + 1}] ${im.subject ?? ""} — ${im.caption ?? ""}`.trim());
  return `IMAGES GIVEN WITH THE BRIEF (numbered; describe entities from what they show):\n${lines.join("\n")}`;
}

/** Which view an image becomes, by entity type and rank. */
function viewFor(tag: string, rank: number, subject = "") {
  const s = subject.toLowerCase();
  if (/logo/.test(s)) return "angle_a" as const;
  if (tag === "character") return rank === 0 ? ("full_body" as const) : /visage|face|portrait/.test(s) ? ("face_front" as const) : ("untagged" as const);
  if (tag === "location") return rank === 0 ? ("establishing" as const) : ("angle_a" as const);
  if (tag === "look") return "mood" as const;
  return rank === 0 ? ("angle_a" as const) : rank === 1 ? ("detail" as const) : ("angle_b" as const);
}

/** Images chosen for an entity: the user's choice wins over the LLM's link. */
export function imagesOf(state: DigestState, entity: { name: string; images?: number[] }): BriefImage[] {
  const imgs = state.images ?? [];
  const same = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return imgs.filter((im, i) => {
    if (im.entity !== undefined) return same(im.entity, entity.name);
    if (entity.images) return entity.images.includes(i + 1);
    // No link from the LLM (mock mode, older analysis): a file named after the entity.
    return !!im.name && norm(im.name).includes(norm(entity.name));
  });
}

/** Puts an entity's images in its reference's main variant (only views it does not have yet). */
export function attachImages(referenceId: string, tag: string, images: BriefImage[]) {
  if (!images.length) return;
  const db = getDb();
  const variant = db.select().from(schema.referenceVariants).where(eq(schema.referenceVariants.referenceId, referenceId)).all()[0];
  if (!variant) return;
  const have = new Set(variant.views.map((v) => v.assetId));
  const views = [...variant.views];
  images.forEach((im, rank) => {
    if (!have.has(im.assetId)) views.push({ assetId: im.assetId, view: viewFor(tag, rank, im.subject) });
  });
  db.update(schema.referenceVariants).set({ views }).where(eq(schema.referenceVariants.id, variant.id)).run();
}
