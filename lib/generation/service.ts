import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Take, TakeStage } from "@/db/schema";
import { generateImage, generateVideo, uploadMedia } from "@/lib/atlas";
import { projectBudgetRefusal } from "@/lib/atlas/budget";
import { DEFAULT_CONFIRM_THRESHOLD_USD, estimateCostUsd } from "@/lib/cost/estimate";
import { stageOption, stagePick } from "@/lib/cost/production";
import { ensurePoller } from "@/lib/jobs/poller";
import { getModel } from "@/lib/models/registry";
import { shotPromptPreview } from "@/lib/prompt/shot";
import type { GenericInputs } from "@/lib/models/types";

export class GenerationError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export interface CreateTakeInput {
  shotId: string;
  modelId: string;
  stage: TakeStage;
  prompt: string;
  negativePrompt?: string;
  seed?: number;
  durationSec?: number;
  /** For video: the keyframe take used as start image. */
  parentTakeId?: string;
  /** Start image given directly (e.g. a frame extracted from the previous shot). */
  startAssetId?: string;
  /** Reference images chosen upstream (canvas RefSelector). Default: automatic selection. */
  referenceAssetIds?: string[];
  /** Canvas node that launched it. */
  nodeId?: string;
  /** Set once the user saw the estimate and confirmed it. */
  confirmedCostUsd?: number;
}

export interface EstimateResult {
  modelId: string;
  costEstimatedUsd: number;
  thresholdUsd: number;
  needsConfirmation: boolean;
}

function threshold(projectSettings: { confirmThresholdUsd?: number } | undefined) {
  return projectSettings?.confirmThresholdUsd ?? DEFAULT_CONFIRM_THRESHOLD_USD;
}

function loadShotContext(shotId: string) {
  const db = getDb();
  const shot = db.select().from(schema.shots).where(eq(schema.shots.id, shotId)).get();
  if (!shot) throw new GenerationError("Plan introuvable", 404);
  const sequence = db.select().from(schema.sequences).where(eq(schema.sequences.id, shot.sequenceId)).get();
  const project = sequence
    ? db.select().from(schema.projects).where(eq(schema.projects.id, sequence.projectId)).get()
    : undefined;
  return { shot, project };
}

export function estimateTake(input: Pick<CreateTakeInput, "shotId" | "modelId" | "durationSec"> & { stage?: TakeStage }): EstimateResult {
  const model = getModel(input.modelId);
  if (!model) throw new GenerationError(`Modèle inconnu : ${input.modelId}`, 400);
  const { shot, project } = loadShotContext(input.shotId);
  const seconds = input.durationSec ?? shot.durationSec;
  const stage = input.stage ?? (model.endpoint === "generateVideo" ? "video" : "keyframe");
  const cost = estimateCostUsd(model, { seconds, option: stageOption(model, project?.settings, stage) });
  const t = threshold(project?.settings);
  return { modelId: model.id, costEstimatedUsd: cost, thresholdUsd: t, needsConfirmation: cost > t };
}

/**
 * Submits one generation and records it as a NEW take (takes are never
 * overwritten). Paid calls are never retried: a submission error marks the
 * take failed.
 */
export async function createTake(input: CreateTakeInput): Promise<Take> {
  const db = getDb();
  const model = getModel(input.modelId);
  if (!model) throw new GenerationError(`Modèle inconnu : ${input.modelId}`, 400);
  const estimate = estimateTake(input);
  if (estimate.needsConfirmation && (input.confirmedCostUsd ?? -1) < estimate.costEstimatedUsd) {
    throw new GenerationError("Confirmation du coût requise", 409, { ...estimate });
  }
  const { project } = loadShotContext(input.shotId);
  if (project) {
    const refusal = await projectBudgetRefusal(project.id, project.settings.budgetUsd, estimate.costEstimatedUsd);
    if (refusal) throw new GenerationError(refusal, 402);
  }

  const generic: GenericInputs = {
    prompt: input.prompt,
    negativePrompt: input.negativePrompt,
    seed: model.supportsSeed ? input.seed : undefined,
    durationSec: input.durationSec,
    // The project's format and definition (9:16, 2K, 720p…), sent only where the model takes them.
    ...stagePick(project?.settings, input.stage === "video" ? "video" : input.stage === "keyframe" ? "keyframe" : "sketch"),
  };

  if (model.kind === "i2i") {
    // Multi-reference keyframe: send the views chosen for this shot's scale (PRD §7).
    const assetIds =
      input.referenceAssetIds ??
      (shotPromptPreview(input.shotId, { keyframe: model.id })?.references?.picked ?? []).map((p) => p.assetId);
    if (assetIds.length === 0) {
      throw new GenerationError("Ce modèle a besoin d'images de référence : branche une référence de la bible avec des vues", 400);
    }
    const urls: string[] = [];
    for (const id of assetIds.slice(0, model.maxReferenceImages ?? assetIds.length)) {
      const asset = db.select().from(schema.assets).where(eq(schema.assets.id, id)).get();
      if (asset) urls.push(await uploadMedia(path.resolve(asset.path)));
    }
    generic.referenceImageUrls = urls;
  }

  if (model.kind === "i2v") {
    let startId = input.startAssetId;
    if (!startId) {
      if (!input.parentTakeId) throw new GenerationError("Une image de départ (prise parente) est requise", 400);
      const parent = db.select().from(schema.takes).where(eq(schema.takes.id, input.parentTakeId)).get();
      startId = parent?.assetId ?? undefined;
    }
    const asset = startId ? db.select().from(schema.assets).where(eq(schema.assets.id, startId)).get() : undefined;
    if (!asset || asset.kind !== "image") throw new GenerationError("Il manque l'image de départ", 400);
    // The local file is the source of truth: re-upload it for a fresh temporary URL.
    generic.startImageUrl = await uploadMedia(path.resolve(asset.path));
  }

  const body = { model: model.id, ...model.mapInputs(generic) };
  const take = db
    .insert(schema.takes)
    .values({
      shotId: input.shotId,
      stage: input.stage,
      parentTakeId: input.parentTakeId,
      nodeId: input.nodeId,
      model: model.id,
      prompt: input.prompt,
      params: body,
      seed: generic.seed,
      status: "queued",
      costEstimatedUsd: estimate.costEstimatedUsd,
    })
    .returning()
    .get();

  try {
    const submitted = model.endpoint === "generateImage" ? await generateImage(body) : await generateVideo(body);
    db.update(schema.takes).set({ predictionId: submitted.predictionId }).where(eq(schema.takes.id, take.id)).run();
    db.insert(schema.jobs)
      .values({ takeId: take.id, predictionId: submitted.predictionId, endpoint: submitted.endpoint })
      .run();
    db.update(schema.shots).set({ status: "generating" }).where(eq(schema.shots.id, input.shotId)).run();
    ensurePoller();
  } catch (err) {
    db.update(schema.takes)
      .set({ status: "failed", error: err instanceof Error ? err.message : String(err) })
      .where(eq(schema.takes.id, take.id))
      .run();
  }
  return db.select().from(schema.takes).where(eq(schema.takes.id, take.id)).get()!;
}
