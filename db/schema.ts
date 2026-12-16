import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { CameraAttrs } from "@/lib/camera/types";
import type { Field } from "@/lib/domain/field";

/** PRD §5. Ids are UUID strings, timestamps are epoch milliseconds. */

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const now = (name: string) => integer(name).notNull().$defaultFn(() => Date.now());

export type DigestedConcept = {
  pitch: Field<string>;
  intention: Field<string>;
  tone: Field<string>;
  audience: Field<string>;
  format: Field<string>;
};

export type ProjectSettings = {
  /** Default model id per role, e.g. { sketch: "...", keyframe: "...", video: "..." } */
  defaultModels: Record<string, string>;
  budgetUsd?: number;
  /** Generations above this estimate need an explicit confirmation (PRD §11). */
  confirmThresholdUsd?: number;
  /** Output format of the storyboard's generations ("9:16"…); only sent to models that take it. */
  aspectRatio?: string;
  /** Definition asked for keyframes ("2K"…) and videos ("720p"…), where the model offers it. */
  keyframeDefinition?: string;
  videoDefinition?: string;
};

export const projects = sqliteTable("projects", {
  id: id(),
  name: text("name").notNull(),
  createdAt: now("created_at"),
  updatedAt: now("updated_at"),
  briefRaw: text("brief_raw").notNull().default(""),
  maturity: integer("maturity").notNull().default(1),
  concept: text("concept", { mode: "json" }).$type<DigestedConcept | null>(),
  /** Brief digester state (diagnosis, idea, proposals, treatment, breakdown). */
  digest: text("digest", { mode: "json" })
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  settings: text("settings", { mode: "json" })
    .$type<ProjectSettings>()
    .notNull()
    .$defaultFn(() => ({ defaultModels: {} })),
  /** The project's free node canvas (independent of sequences and shots). */
  canvas: text("canvas", { mode: "json" })
    .$type<{ nodes: unknown[]; edges: unknown[] }>()
    .notNull()
    .$defaultFn(() => ({ nodes: [], edges: [] })),
});

export const sequences = sqliteTable(
  "sequences",
  {
    id: id(),
    projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    order: integer("order").notNull(),
    title: text("title", { mode: "json" }).$type<Field<string>>().notNull(),
    summary: text("summary", { mode: "json" }).$type<Field<string>>().notNull(),
    locationRefId: text("location_ref_id"),
  },
  (t) => [index("sequences_project_idx").on(t.projectId)],
);

export type ShotStatus = "to_write" | "to_generate" | "generating" | "to_review" | "approved";
export type ShotGraph = { nodes: unknown[]; edges: unknown[] };

export const shots = sqliteTable(
  "shots",
  {
    id: id(),
    sequenceId: text("sequence_id").notNull().references(() => sequences.id, { onDelete: "cascade" }),
    order: integer("order").notNull(),
    description: text("description", { mode: "json" }).$type<Field<string>>().notNull(),
    dialogue: text("dialogue", { mode: "json" }).$type<Field<string> | null>(),
    sound: text("sound", { mode: "json" }).$type<Field<string> | null>(),
    durationSec: real("duration_sec").notNull().default(3),
    camera: text("camera", { mode: "json" }).$type<Field<CameraAttrs>>().notNull(),
    recipeId: text("recipe_id").notNull().default("free"),
    graph: text("graph", { mode: "json" })
      .$type<ShotGraph>()
      .notNull()
      .$defaultFn(() => ({ nodes: [], edges: [] })),
    refIds: text("ref_ids", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .$defaultFn(() => []),
    framing: text("framing", { mode: "json" }).$type<Record<string, "left" | "center" | "right"> | null>(),
    selectedTakeId: text("selected_take_id"),
    status: text("status").$type<ShotStatus>().notNull().default("to_write"),
  },
  (t) => [index("shots_sequence_idx").on(t.sequenceId)],
);

export type TakeStage = "sketch" | "keyframe" | "video";
export type TakeStatus = "queued" | "processing" | "completed" | "failed";

export const takes = sqliteTable(
  "takes",
  {
    id: id(),
    shotId: text("shot_id").notNull().references(() => shots.id, { onDelete: "cascade" }),
    stage: text("stage").$type<TakeStage>().notNull(),
    assetId: text("asset_id").references(() => assets.id),
    parentTakeId: text("parent_take_id"),
    /** Canvas node that produced this take (generation node id in the shot graph). */
    nodeId: text("node_id"),
    model: text("model").notNull(),
    prompt: text("prompt").notNull(),
    params: text("params", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    seed: integer("seed"),
    predictionId: text("prediction_id"),
    status: text("status").$type<TakeStatus>().notNull().default("queued"),
    costEstimatedUsd: real("cost_estimated_usd").notNull(),
    costActualUsd: real("cost_actual_usd"),
    error: text("error"),
    createdAt: now("created_at"),
  },
  (t) => [index("takes_shot_idx").on(t.shotId)],
);

export type ReferenceTag = "character" | "location" | "object" | "look" | "composition" | "free";
export type RefView =
  | "face_front" | "face_34" | "profile" | "full_body" | "expression"
  | "establishing" | "angle_a" | "angle_b" | "detail" | "mood" | "palette" | "untagged";

export const references = sqliteTable(
  "references",
  {
    id: id(),
    projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    scope: text("scope").$type<"bible" | "local">().notNull().default("local"),
    shotId: text("shot_id").references(() => shots.id, { onDelete: "cascade" }),
    tag: text("tag").$type<ReferenceTag>().notNull().default("free"),
    name: text("name").notNull(),
    /** Frozen descriptor injected verbatim into prompts, never rewritten by an LLM. */
    descriptor: text("descriptor").notNull().default(""),
    updatedAt: now("updated_at"),
  },
  (t) => [index("references_project_idx").on(t.projectId)],
);

export const referenceVariants = sqliteTable(
  "reference_variants",
  {
    id: id(),
    referenceId: text("reference_id").notNull().references(() => references.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    views: text("views", { mode: "json" })
      .$type<{ assetId: string; view: RefView }[]>()
      .notNull()
      .$defaultFn(() => []),
  },
  (t) => [index("variants_reference_idx").on(t.referenceId)],
);

export const assets = sqliteTable(
  "assets",
  {
    id: id(),
    kind: text("kind").$type<"image" | "video" | "audio">().notNull(),
    /** Path relative to the project root, under storage/assets/. */
    path: text("path").notNull(),
    width: integer("width"),
    height: integer("height"),
    durationSec: real("duration_sec"),
    sha256: text("sha256").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [index("assets_sha_idx").on(t.sha256)],
);

/**
 * Candidate image generated by the reference-pack assistant for one view.
 * Kept even when rejected: validating one adds it to the variant's views.
 */
export const refGenerations = sqliteTable(
  "ref_generations",
  {
    id: id(),
    referenceId: text("reference_id").notNull().references(() => references.id, { onDelete: "cascade" }),
    variantId: text("variant_id").notNull().references(() => referenceVariants.id, { onDelete: "cascade" }),
    view: text("view").$type<RefView>().notNull(),
    sourceAssetId: text("source_asset_id").references(() => assets.id),
    assetId: text("asset_id").references(() => assets.id),
    model: text("model").notNull(),
    prompt: text("prompt").notNull(),
    params: text("params", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    predictionId: text("prediction_id"),
    status: text("status").$type<TakeStatus>().notNull().default("queued"),
    validated: integer("validated", { mode: "boolean" }).notNull().default(false),
    costEstimatedUsd: real("cost_estimated_usd").notNull(),
    costActualUsd: real("cost_actual_usd"),
    error: text("error"),
    createdAt: now("created_at"),
  },
  (t) => [index("refgen_reference_idx").on(t.referenceId)],
);

/**
 * Output of a generation node of the project canvas. Results stay in the
 * canvas until the user sends one to a shot, which creates a Take there.
 */
/** One layer of a decomposed image: its file, stacking order and box in the base image (pixels). */
export interface RunLayer {
  assetId: string;
  z: number;
  /** [x1, y1, x2, y2] in the base image; absent on the base. */
  box?: [number, number, number, number];
  name?: string;
  description?: string;
}

export interface NodeRunMeta {
  /** Base image size (pixels): the frame the boxes refer to. */
  width?: number;
  height?: number;
  /** Base first (z 0), then layers bottom-up. */
  layers?: RunLayer[];
  /** Voice off: the voice id that read the text. */
  voice?: string;
}

export const nodeRuns = sqliteTable(
  "node_runs",
  {
    id: id(),
    projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    /** Legacy: results made in a per-shot canvas before the project canvas. */
    shotId: text("shot_id").references(() => shots.id, { onDelete: "set null" }),
    nodeId: text("node_id").notNull(),
    kind: text("kind").$type<"image" | "video" | "audio">().notNull(),
    model: text("model").notNull(),
    prompt: text("prompt").notNull(),
    params: text("params", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    seed: integer("seed"),
    predictionId: text("prediction_id"),
    status: text("status").$type<TakeStatus>().notNull().default("queued"),
    assetId: text("asset_id").references(() => assets.id),
    costEstimatedUsd: real("cost_estimated_usd").notNull(),
    costActualUsd: real("cost_actual_usd"),
    error: text("error"),
    /** Take created when the user sent this result to the shot. */
    sentTakeId: text("sent_take_id"),
    /** Layer decomposition: the base and every layer with its place (see NodeRunMeta). */
    meta: text("meta", { mode: "json" }).$type<NodeRunMeta>(),
    createdAt: now("created_at"),
  },
  (t) => [index("node_runs_project_idx").on(t.projectId)],
);

export type JobStatus = "active" | "completed" | "failed";

export const jobs = sqliteTable(
  "jobs",
  {
    id: id(),
    /** Exactly one of takeId / refGenerationId is set. */
    takeId: text("take_id").references(() => takes.id, { onDelete: "cascade" }),
    refGenerationId: text("ref_generation_id").references(() => refGenerations.id, { onDelete: "cascade" }),
    nodeRunId: text("node_run_id").references(() => nodeRuns.id, { onDelete: "cascade" }),
    predictionId: text("prediction_id").notNull(),
    endpoint: text("endpoint").$type<"generateImage" | "generateVideo" | "generateAudio">().notNull(),
    status: text("status").$type<JobStatus>().notNull().default("active"),
    attempts: integer("attempts").notNull().default(0),
    lastPolledAt: integer("last_polled_at"),
    nextPollAt: integer("next_poll_at").notNull().$defaultFn(() => Date.now()),
    error: text("error"),
    createdAt: now("created_at"),
  },
  (t) => [index("jobs_status_idx").on(t.status)],
);

export type Project = typeof projects.$inferSelect;
export type Sequence = typeof sequences.$inferSelect;
export type Shot = typeof shots.$inferSelect;
export type Take = typeof takes.$inferSelect;
export type Reference = typeof references.$inferSelect;
export type ReferenceVariant = typeof referenceVariants.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type RefGeneration = typeof refGenerations.$inferSelect;
export type NodeRun = typeof nodeRuns.$inferSelect;
