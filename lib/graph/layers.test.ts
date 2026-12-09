import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CanvasGraph } from "./types";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "nikka-layers-"));
  process.env.NIKKA_MOCK_ATLAS = "1";
  process.env.NIKKA_MOCK_DELAY_MS = "20";
  process.env.NIKKA_ASSETS_DIR = path.join(dir, "assets");
  process.env.NIKKA_DB_PATH = path.join(dir, "test.db");
});
afterAll(async () => {
  const { stopPoller } = await import("@/lib/jobs/poller");
  stopPoller();
  await rm(dir, { recursive: true, force: true });
});

const node = (id: string, type: CanvasGraph["nodes"][number]["type"], data = {}) => ({ id, type, position: { x: 0, y: 0 }, data });
const edge = (source: string, sourceHandle: string, target: string, targetHandle: string) => ({ id: `${source}-${target}-${targetHandle}`, source, sourceHandle, target, targetHandle });

async function pixel(png: Buffer, x: number, y: number) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * 4;
  return [data[i], data[i + 1], data[i + 2], data[i + 3]];
}

async function settle(projectId: string) {
  const { getDb, schema } = await import("@/db");
  const { pollDueJobs } = await import("@/lib/jobs/poller");
  for (let i = 0; i < 100; i++) {
    await pollDueJobs(Date.now() + 60_000);
    const runs = getDb().select().from(schema.nodeRuns).where(eq(schema.nodeRuns.projectId, projectId)).all();
    if (runs.every((r) => r.status === "completed" || r.status === "failed")) return runs;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("jobs never settled");
}

describe("flattening layers", () => {
  it("places, fades, mirrors, blends and clips each layer", async () => {
    const { renderComposition } = await import("@/lib/media/compose");
    const red = path.join(dir, "red.png");
    const half = path.join(dir, "half.png"); // left half blue, right half green
    await writeFile(red, await sharp({ create: { width: 10, height: 10, channels: 4, background: "#ff0000" } }).png().toBuffer());
    await writeFile(
      half,
      await sharp({ create: { width: 20, height: 10, channels: 4, background: "#00ff00" } })
        .composite([{ input: await sharp({ create: { width: 10, height: 10, channels: 4, background: "#0000ff" } }).png().toBuffer(), left: 0, top: 0 }])
        .png()
        .toBuffer(),
    );
    const png = await renderComposition({
      width: 100,
      height: 50,
      background: "#ffffff",
      layers: [
        { file: red, x: 0, y: 0, w: 40, h: 40, opacity: 1, blend: "normal", flipX: false },
        // Half transparent over white.
        { file: red, x: 60, y: 0, w: 20, h: 20, opacity: 0.5, blend: "normal", flipX: false },
        // Mirrored: blue ends up on the right; hangs over the bottom-right corner.
        { file: half, x: 80, y: 40, w: 40, h: 20, opacity: 1, blend: "normal", flipX: true },
        // Multiply over the red square: red × white stays red, outside it stays white.
        { file: red, x: 30, y: 30, w: 20, h: 20, opacity: 1, blend: "multiply", flipX: false },
      ],
    });
    const meta = await sharp(png).metadata();
    expect([meta.width, meta.height]).toEqual([100, 50]);
    expect(await pixel(png, 5, 5)).toEqual([255, 0, 0, 255]);
    const faded = await pixel(png, 65, 5);
    expect(faded[0]).toBe(255);
    expect(faded[1]).toBeGreaterThan(110);
    expect(faded[1]).toBeLessThan(145);
    expect(await pixel(png, 85, 45)).toEqual([0, 255, 0, 255]); // mirrored: green on the left now
    expect(await pixel(png, 35, 35)).toEqual([255, 0, 0, 255]);
    expect(await pixel(png, 45, 45)).toEqual([255, 0, 0, 255]); // white × red = red
    expect(await pixel(png, 55, 45)).toEqual([255, 255, 255, 255]);
  });
});

describe("cutout, decomposition and composition (mock)", () => {
  it("decomposes an image into placed layers, rebuilds it, and cuts a subject out", async () => {
    const { getDb, schema } = await import("@/db");
    const { storeAsset } = await import("@/lib/media/store");
    const { makeMockPng, MOCK_LAYERS } = await import("@/lib/atlas/mock");
    const { writeGraph, runNode, getCanvas, assetsOf, estimateRun } = await import("./run");
    const { composeViewOf, renderComposeNode } = await import("./compose");
    const db = getDb();
    const project = db.insert(schema.projects).values({ name: "Calques", settings: { defaultModels: {} } }).returning().get();
    const photo = await storeAsset(makeMockPng("336699"), "image/png", "photo.png");
    const logo = await storeAsset(makeMockPng("ffcc00", 64, 64), "image/png", "logo.png");

    writeGraph(project.id, {
      nodes: [
        node("img", "image", { assetId: photo.id }),
        node("logo", "image", { assetId: logo.id }),
        node("dec", "decompose", { layerCount: 6 }),
        node("cut", "removeBackground"),
        node("comp", "compose"),
      ],
      edges: [
        edge("img", "image", "dec", "image"),
        edge("img", "image", "cut", "image"),
        edge("dec", "layers", "comp", "layers"),
        edge("logo", "image", "comp", "images"),
      ],
    });

    // No prompt needed; the decomposition is one call.
    // Billed per image returned: estimated on the most it may return (6).
    expect(estimateRun(project.id, { nodeId: "dec" }).costEstimatedUsd).toBe(0.018);
    const dec = await runNode(project.id, { nodeId: "dec" });
    expect(dec.runs[0].params).toMatchObject({ num_images: 6 });
    expect(dec.runs[0].params).not.toHaveProperty("prompt");
    await runNode(project.id, { nodeId: "cut" });
    const runs = await settle(project.id);

    // One result with the base and every layer, boxes kept.
    const decRun = runs.find((r) => r.nodeId === "dec")!;
    expect(runs.filter((r) => r.nodeId === "dec")).toHaveLength(1);
    expect(decRun.meta?.layers?.map((l) => l.z)).toEqual([0, 1, 2, 3]);
    expect(decRun.meta?.layers?.[1].box).toEqual([...MOCK_LAYERS[0].box]);
    expect(decRun.meta?.layers?.[2].name).toBe("logo");
    expect([decRun.meta?.width, decRun.meta?.height]).toEqual([512, 288]);

    // "calque choisi": the first layer by default, then the one picked.
    const graph = getCanvas(project.id).graph;
    const decNode = graph.nodes.find((n) => n.id === "dec")!;
    expect(assetsOf(decNode, runs)).toEqual([decRun.meta!.layers![1].assetId]);
    expect(assetsOf({ ...decNode, data: { ...decNode.data, layerIndex: 3 } }, runs)).toEqual([decRun.meta!.layers![3].assetId]);

    // The cutout has a transparent background.
    const cut = runs.find((r) => r.nodeId === "cut")!;
    const cutFile = db.select().from(schema.assets).where(eq(schema.assets.id, cut.assetId!)).get()!;
    expect((await pixel(await sharp(cutFile.path).png().toBuffer(), 2, 2))[3]).toBe(0);

    // Composition: frame of the decomposed image, layers in place, the logo on top in the middle.
    const view = composeViewOf(project.id, "comp");
    expect([view.width, view.height]).toEqual([512, 288]);
    expect(view.layers.map((l) => l.key)).toEqual(["dec#0", "dec#1", "dec#2", "dec#3", "logo:0"]);
    expect(view.layers[1].placement).toMatchObject({ x: 40, y: 30, w: 170, h: 240 });
    const logoLayer = view.layers[4].placement;
    expect(logoLayer.x + logoLayer.w / 2).toBeCloseTo(256);

    // Rebuilt image = the base with the layers back on it; a new result each time.
    const first = await renderComposeNode(project.id, "comp");
    const firstFile = db.select().from(schema.assets).where(eq(schema.assets.id, first.assetId!)).get()!;
    expect([firstFile.width, firstFile.height]).toEqual([512, 288]);
    expect(first.costActualUsd).toBe(0);

    // Edited: logo hidden, subject moved, frame changed. Saved order and placements are kept.
    const g2 = getCanvas(project.id).graph;
    const comp = g2.nodes.find((n) => n.id === "comp")!;
    comp.data.compose = {
      width: 400,
      height: 400,
      background: "#000000",
      order: ["logo:0", "dec#0"],
      layers: { "logo:0": { ...logoLayer, hidden: true }, "dec#1": { ...view.layers[1].placement, x: 0 } },
    };
    writeGraph(project.id, g2);
    const edited = composeViewOf(project.id, "comp");
    expect(edited.layers.map((l) => l.key)).toEqual(["logo:0", "dec#0", "dec#1", "dec#2", "dec#3"]);
    expect(edited.layers[2].placement.x).toBe(0);
    const second = await renderComposeNode(project.id, "comp");
    expect(second.id).not.toBe(first.id);
    const secondFile = db.select().from(schema.assets).where(eq(schema.assets.id, second.assetId!)).get()!;
    expect([secondFile.width, secondFile.height]).toEqual([400, 400]);
  });
});

describe("catalog: cutout and layer models", () => {
  it("classifies and maps them", async () => {
    const { classify, describe: describeModel, entryFromDescriptor } = await import("@/lib/models/catalog-adapter");
    expect(classify({ model: "bria/rmbg-2.0/remove-background", type: "Image" })).toBe("cutout");
    expect(classify({ model: "bytedance/seedream-v5.5/layer-decomposition", type: "Image" })).toBe("layers");
    expect(classify({ model: "google/nano-banana-pro/edit", type: "Image" })).toBe("i2i");
    const { CatalogModelSchema, ModelInputSchemaSchema } = await import("@/lib/atlas/schemas");
    const m = CatalogModelSchema.parse({ model: "bytedance/seedream-v5.5/layer-decomposition", type: "Image", price: { actual: { base_price: "0.014", unit: "image" } } });
    const schema = ModelInputSchemaSchema.parse({
      required: ["image"],
      properties: {
        image: { type: "string" },
        prompt: { type: "string" },
        num_images: { type: "integer", minimum: 2, maximum: 100, default: 30 },
        resolution: { type: "string", enum: ["auto", "1k", "1.5k", "2k"], default: "auto" },
      },
    });
    const d = describeModel(m, schema, { usd: 0.014, unit: "image" });
    expect(d.pricing.unit).toBe("image");
    const e = entryFromDescriptor(d);
    expect(e.maxLayers).toBe(100);
    const body = e.mapInputs({ prompt: "", sourceImageUrl: "https://x/a.png", layerCount: 8 });
    expect(body).toMatchObject({ image: "https://x/a.png", num_images: 8 });
    expect(body).not.toHaveProperty("prompt");
    expect(e.mapInputs({ prompt: "le logo", sourceImageUrl: "https://x/a.png", layerCount: 500 })).toMatchObject({ prompt: "le logo", num_images: 100 });
  });
});

describe("decomposition price", () => {
  it("is cautious until a bill: the published price, per image it may return", async () => {
    const { writeFile: write } = await import("node:fs/promises");
    const { describe: describeModel } = await import("@/lib/models/catalog-adapter");
    const { CatalogModelSchema, ModelInputSchemaSchema } = await import("@/lib/atlas/schemas");
    const m = CatalogModelSchema.parse({ model: "bytedance/seedream-v5.5/layer-decomposition", type: "Image", price: { actual: { base_price: "0.014", unit: "image" } } });
    const d = describeModel(m, ModelInputSchemaSchema.parse({ required: ["image"], properties: { image: { type: "string" }, num_images: { type: "integer", minimum: 2, maximum: 100 } } }), { usd: 0.014, unit: "image" });
    await write(path.join(dir, "models.json"), JSON.stringify({ media: [d], llm: [], observed: {} }));
    const { readStore, recordObservedPrice } = await import("@/lib/models/store");
    const entry = () => readStore().entries.find((e) => e.id === d.id)!;
    expect(entry().pricing.usd).toBe(0.7406);
    expect(entry().priceConfirmed).toBe(false);
    // A bill of 0.14 for 10 images returned: 0.014 per image, confirmed.
    recordObservedPrice(d.id, 0.014);
    expect(entry().pricing.usd).toBe(0.014);
    expect(entry().priceConfirmed).toBe(true);
  });
});
