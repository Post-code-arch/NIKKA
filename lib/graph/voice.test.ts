import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CanvasGraph } from "./types";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "nikka-voice-"));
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

describe("voice off node (mock)", () => {
  it("quotes on the text length, reads with the chosen voice, keeps an audio take", async () => {
    const { getDb, schema } = await import("@/db");
    const { writeGraph, runNode, estimateRun } = await import("./run");
    const db = getDb();
    const project = db.insert(schema.projects).values({ name: "Voix", settings: { defaultModels: {} } }).returning().get();
    const text = "x".repeat(2500);
    writeGraph(project.id, {
      nodes: [node("vo", "voiceOver", { modelId: "mock/text-to-speech", text, voice: "Laura" }), node("empty", "voiceOver", { modelId: "mock/text-to-speech" })],
      edges: [],
    });

    // $0.08 per 1,000 characters.
    expect(estimateRun(project.id, { nodeId: "vo" }).unitCostUsd).toBe(0.2);
    // Two variants always ask for a confirmation; nothing is sent without it.
    await expect(runNode(project.id, { nodeId: "vo", variants: 2 })).rejects.toMatchObject({ status: 409 });
    const { runs } = await runNode(project.id, { nodeId: "vo", variants: 2, confirmedCostUsd: 0.4 });
    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatchObject({ kind: "audio", prompt: text, meta: { voice: "Laura" } });
    expect(runs[0].params).toMatchObject({ text, voice: "Laura" });

    const done = await settle(project.id);
    expect(done.map((r) => r.status)).toEqual(["completed", "completed"]);
    const asset = db.select().from(schema.assets).where(eq(schema.assets.id, done[0].assetId!)).get()!;
    expect(asset.kind).toBe("audio");
    expect(asset.path).toMatch(/\.wav$/);
    expect((await readFile(asset.path)).subarray(0, 4).toString()).toBe("RIFF");
    expect(asset.durationSec).toBeGreaterThan(0);

    // An empty node costs nothing and sends nothing.
    expect(estimateRun(project.id, { nodeId: "empty" }).costEstimatedUsd).toBe(0);
    await expect(runNode(project.id, { nodeId: "empty" })).rejects.toThrow(/Écris le texte de la voix off/);
  });

  it("reads the wired text and refuses a voice the model does not have", async () => {
    const { getDb, schema } = await import("@/db");
    const { writeGraph, runNode } = await import("./run");
    const project = getDb().insert(schema.projects).values({ name: "Voix 2", settings: { defaultModels: {} } }).returning().get();
    writeGraph(project.id, {
      nodes: [
        node("t", "text", { text: "Texte branché" }),
        node("vo", "voiceOver", { modelId: "mock/text-to-speech", text: "ignoré" }),
        node("bad", "voiceOver", { modelId: "mock/text-to-speech", text: "Bonjour", voice: "Personne" }),
      ],
      edges: [edge("t", "text", "vo", "prompt")],
    });
    const { runs } = await runNode(project.id, { nodeId: "vo" });
    // No voice chosen: the model's default one.
    expect(runs[0]).toMatchObject({ prompt: "Texte branché", meta: { voice: "Roger" } });
    await expect(runNode(project.id, { nodeId: "bad" })).rejects.toThrow(/n'a pas cette voix/);
    await settle(project.id);
  });

  it("refuses a text over the hard limit", async () => {
    const { getDb, schema } = await import("@/db");
    const { writeGraph, runNode } = await import("./run");
    const project = getDb().insert(schema.projects).values({ name: "Voix 3", settings: { defaultModels: {} } }).returning().get();
    writeGraph(project.id, { nodes: [node("vo", "voiceOver", { modelId: "mock/text-to-speech", text: "a".repeat(10_001) })], edges: [] });
    await expect(runNode(project.id, { nodeId: "vo", confirmedCostUsd: 1 })).rejects.toThrow(/Texte trop long/);
  });
});
