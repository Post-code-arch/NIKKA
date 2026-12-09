import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { NodeRun } from "@/db/schema";
import { GenerationError } from "@/lib/generation/service";
import { renderComposition } from "@/lib/media/compose";
import { storeAsset } from "@/lib/media/store";
import { assetsOf, nodeRunsOf, selectedRun } from "./run";
import { NODE_SPECS, incoming, sanitizeGraph, type CanvasGraph, type GraphNode, type LayerPlacement } from "./types";

/**
 * A Composition node stacks images: the layers of a decomposed image (already in
 * place) and any images wired on "images". Its placements live in the node;
 * "Appliquer" flattens them into a new result (local, free).
 */

export interface ComposeLayer {
  /** "<node>#<z>" for a decomposed layer, "<node>:<i>" for the i-th image on "images". */
  key: string;
  assetId: string;
  name: string;
  /** Natural size of the image file. */
  natural: { w: number; h: number };
  placement: LayerPlacement;
  fromPile: boolean;
}

export interface ComposeView {
  width: number;
  height: number;
  background: string;
  /** Bottom → top. */
  layers: ComposeLayer[];
}

const DEFAULT_FRAME = { w: 1080, h: 1920 };

function loadGraph(projectId: string) {
  const project = getDb().select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!project) throw new GenerationError("Projet introuvable", 404);
  return sanitizeGraph(project.canvas);
}

function sourceName(node: GraphNode): string {
  if (node.type === "reference" && node.data.referenceId) {
    const ref = getDb().select().from(schema.references).where(eq(schema.references.id, node.data.referenceId)).get();
    if (ref) return ref.name;
  }
  return NODE_SPECS[node.type].label;
}

const placement = (x: number, y: number, w: number, h: number): LayerPlacement => ({
  x,
  y,
  w: Math.max(1, w),
  h: Math.max(1, h),
  opacity: 1,
  blend: "normal",
  hidden: false,
  flipX: false,
});

export function composeView(graph: CanvasGraph, node: GraphNode, runs: NodeRun[]): ComposeView {
  if (node.type !== "compose") throw new GenerationError("Ce node n'est pas une composition", 400);
  const cfg = node.data.compose;

  // The decomposed image (at most one pile), then the images in link order.
  const pileNode = incoming(graph, node.id, "layers")[0];
  const pileRun = pileNode ? selectedRun(pileNode, runs) : undefined;
  const pile = pileRun?.meta?.layers ?? [];
  const images = incoming(graph, node.id, "images").flatMap((n) =>
    assetsOf(n, runs).map((assetId, i) => ({ key: `${n.id}:${i}`, assetId, name: sourceName(n) })),
  );
  const ids = [...pile.map((l) => l.assetId), ...images.map((i) => i.assetId)];
  const assets = ids.length ? getDb().select().from(schema.assets).where(inArray(schema.assets.id, ids)).all() : [];
  const natural = (id: string) => {
    const a = assets.find((x) => x.id === id);
    return { w: a?.width ?? 512, h: a?.height ?? 512 };
  };

  // Frame: as set, else the decomposed image's, else the first image's.
  const pileW = pileRun?.meta?.width ?? (pile[0] ? natural(pile[0].assetId).w : undefined);
  const pileH = pileRun?.meta?.height ?? (pile[0] ? natural(pile[0].assetId).h : undefined);
  const first = images[0] ? natural(images[0].assetId) : undefined;
  const width = cfg?.width ?? pileW ?? first?.w ?? DEFAULT_FRAME.w;
  const height = cfg?.height ?? pileH ?? first?.h ?? DEFAULT_FRAME.h;

  const defaults: ComposeLayer[] = [];
  if (pileNode && pile.length) {
    const sx = width / (pileW ?? width);
    const sy = height / (pileH ?? height);
    for (const l of pile) {
      const n = natural(l.assetId);
      const [x1, y1, x2, y2] = l.box ?? [0, 0, pileW ?? n.w, pileH ?? n.h];
      defaults.push({
        key: `${pileNode.id}#${l.z}`,
        assetId: l.assetId,
        name: l.name ?? (l.z === 0 ? "fond" : `calque ${l.z}`),
        natural: n,
        placement: placement(x1 * sx, y1 * sy, (x2 - x1) * sx, (y2 - y1) * sy),
        fromPile: true,
      });
    }
  }
  images.forEach((im, i) => {
    const n = natural(im.assetId);
    // Without a decomposed image, the first image covers the frame; the others sit in the middle.
    const cover = i === 0 && !defaults.length;
    const s = cover ? Math.max(width / n.w, height / n.h) : Math.min((0.6 * width) / n.w, (0.6 * height) / n.h);
    const w = n.w * s;
    const h = n.h * s;
    defaults.push({ key: im.key, assetId: im.assetId, name: im.name, natural: n, placement: placement((width - w) / 2, (height - h) / 2, w, h), fromPile: false });
  });

  // Saved order first (layers still wired), then new layers in their default order.
  const byKey = new Map(defaults.map((d) => [d.key, d]));
  const order = [...(cfg?.order ?? []).filter((k) => byKey.has(k)), ...defaults.map((d) => d.key).filter((k) => !cfg?.order?.includes(k))];
  const layers = order.map((k) => {
    const d = byKey.get(k)!;
    return { ...d, placement: cfg?.layers[k] ?? d.placement };
  });
  return { width, height, background: cfg?.background ?? "transparent", layers };
}

export function composeViewOf(projectId: string, nodeId: string): ComposeView {
  const graph = loadGraph(projectId);
  const node = graph.nodes.find((n) => n.id === nodeId);
  if (!node) throw new GenerationError("Node introuvable", 404);
  return composeView(graph, node, nodeRunsOf(projectId));
}

/** Flattens the saved composition into a new result of the node (never overwrites an earlier one). */
export async function renderComposeNode(projectId: string, nodeId: string): Promise<NodeRun> {
  const view = composeViewOf(projectId, nodeId);
  const visible = view.layers.filter((l) => !l.placement.hidden);
  if (!visible.length) throw new GenerationError("Aucun calque visible : branche une image ou une pile de calques", 400);
  const db = getDb();
  const files = db.select().from(schema.assets).where(inArray(schema.assets.id, visible.map((l) => l.assetId))).all();
  const png = await renderComposition({
    width: view.width,
    height: view.height,
    background: view.background,
    layers: visible.map((l) => {
      const f = files.find((a) => a.id === l.assetId);
      if (!f) throw new GenerationError("Image d'un calque introuvable", 404);
      return { file: path.resolve(f.path), ...l.placement };
    }),
  });
  const asset = await storeAsset(png, "image/png", "composition.png");
  return db
    .insert(schema.nodeRuns)
    .values({
      projectId,
      nodeId,
      kind: "image",
      model: "local/composition",
      prompt: "",
      params: { width: view.width, height: view.height, background: view.background, layers: visible.map((l) => ({ key: l.key, ...l.placement })) },
      status: "completed",
      assetId: asset.id,
      costEstimatedUsd: 0,
      costActualUsd: 0,
    })
    .returning()
    .get();
}
