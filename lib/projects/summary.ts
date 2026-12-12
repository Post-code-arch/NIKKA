import { desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { projectSpentUsd } from "@/lib/atlas/budget";

/** One project as the Projects screen lists it. */
export interface ProjectCard {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  sequences: number;
  shots: number;
  references: number;
  canvasNodes: number;
  spentUsd: number;
  budgetUsd: number | null;
  aspectRatio: string | null;
  /** Image shown on the card: a retained keyframe, else a canvas result, a brief image or a reference view. */
  coverAssetId: string | null;
}

export async function projectCards(): Promise<ProjectCard[]> {
  const db = getDb();
  const projects = db.select().from(schema.projects).orderBy(desc(schema.projects.updatedAt)).all();
  const cards: ProjectCard[] = [];
  for (const p of projects) {
    const sequences = db.select({ id: schema.sequences.id }).from(schema.sequences).where(eq(schema.sequences.projectId, p.id)).all();
    const shots = sequences.length
      ? db.select({ id: schema.shots.id, selectedTakeId: schema.shots.selectedTakeId }).from(schema.shots).where(inArray(schema.shots.sequenceId, sequences.map((s) => s.id))).all()
      : [];
    const refs = db.select({ id: schema.references.id }).from(schema.references).where(eq(schema.references.projectId, p.id)).all();
    cards.push({
      id: p.id,
      name: p.name,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      sequences: sequences.length,
      shots: shots.length,
      references: refs.length,
      canvasNodes: ((p.canvas as { nodes?: unknown[] } | null)?.nodes ?? []).length,
      spentUsd: Math.round((await projectSpentUsd(p.id)) * 10000) / 10000,
      budgetUsd: p.settings.budgetUsd ?? null,
      aspectRatio: p.settings.aspectRatio ?? null,
      coverAssetId: cover(p, shots, refs.map((r) => r.id)),
    });
  }
  return cards;
}

function cover(
  p: typeof schema.projects.$inferSelect,
  shots: { id: string; selectedTakeId: string | null }[],
  refIds: string[],
): string | null {
  const db = getDb();
  const image = (assetId: string | null | undefined) => {
    if (!assetId) return null;
    const a = db.select({ kind: schema.assets.kind }).from(schema.assets).where(eq(schema.assets.id, assetId)).get();
    return a?.kind === "image" ? assetId : null;
  };
  // A keyframe retained on the first shots, else the latest completed image take.
  for (const s of shots) {
    if (!s.selectedTakeId) continue;
    const t = db.select({ assetId: schema.takes.assetId }).from(schema.takes).where(eq(schema.takes.id, s.selectedTakeId)).get();
    if (image(t?.assetId)) return t!.assetId;
  }
  if (shots.length) {
    const t = db
      .select({ assetId: schema.takes.assetId })
      .from(schema.takes)
      .where(inArray(schema.takes.shotId, shots.map((s) => s.id)))
      .orderBy(desc(schema.takes.createdAt))
      .all()
      .find((x) => image(x.assetId));
    if (t) return t.assetId;
  }
  const run = db
    .select({ assetId: schema.nodeRuns.assetId, kind: schema.nodeRuns.kind })
    .from(schema.nodeRuns)
    .where(eq(schema.nodeRuns.projectId, p.id))
    .orderBy(desc(schema.nodeRuns.createdAt))
    .all()
    .find((r) => r.kind === "image" && r.assetId);
  if (run) return run.assetId;
  const briefImage = (p.digest as { images?: { assetId: string }[] } | null)?.images?.[0]?.assetId;
  if (image(briefImage)) return briefImage!;
  if (refIds.length) {
    const variant = db.select({ views: schema.referenceVariants.views }).from(schema.referenceVariants).where(inArray(schema.referenceVariants.referenceId, refIds)).all().find((v) => v.views.length);
    if (variant) return variant.views[0].assetId;
  }
  return null;
}
