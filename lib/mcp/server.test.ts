import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "nikka-mcp-"));
  process.env.NIKKA_MOCK_ATLAS = "1";
  process.env.NIKKA_MOCK_DELAY_MS = "10";
  process.env.NIKKA_DB_PATH = path.join(dir, "t.db");
  process.env.NIKKA_ASSETS_DIR = path.join(dir, "assets");
});
afterAll(async () => {
  (await import("@/lib/jobs/poller")).stopPoller();
  await rm(dir, { recursive: true, force: true });
});

async function connect() {
  const { createNikkaServer } = await import("./server");
  const server = createNikkaServer("http://localhost:3000");
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await server.connect(a);
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })) as CallToolResult;
  /** A tool's JSON answer; fails the test on a tool error. */
  const json = async <T = Record<string, unknown>>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const r = await call(name, args);
    const first = r.content[0];
    const body = first?.type === "text" ? first.text : "";
    if (r.isError) throw new Error(`${name}: ${body}`);
    try {
      return JSON.parse(body) as T;
    } catch {
      return body as T;
    }
  };
  return { client, call, json };
}

type Summary = {
  sequences: { id: string; shots: { id: string; action: string; camera: { scale: string; angle: string }; references: string[]; takes: { id: string; status: string; stage: string }[] }[] }[];
  bible: { id: string; descriptor: string }[];
  production: { sketchModel: string; aspectRatio: string };
};

describe("NIKKA MCP server", () => {
  it("introduces itself: instructions and every tool", async () => {
    const { client } = await connect();
    expect(client.getInstructions()).toMatch(/quoted first/);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        "add_reference",
        "add_sequence",
        "add_shot",
        "choose_concept",
        "create_project",
        "digest_brief",
        "generate",
        "get_brief",
        "get_project",
        "list_models",
        "list_projects",
        "set_production",
        "show_project",
        "update_shot",
        "validate_brief_level",
        "view_take",
        "write_brief",
      ].sort(),
    );
    expect(tools.find((t) => t.name === "list_projects")?.annotations?.readOnlyHint).toBe(true);
  });

  it("builds a storyboard, quotes a generation, launches it only with the token, and shows the take", async () => {
    const { json, call } = await connect();
    const { activity } = await import("./activity");
    const before = activity().revision;

    const p = await json<{ id: string; openInApp: string }>("create_project", { name: "Par Claude" });
    expect(p.openInApp).toBe(`http://localhost:3000/storyboard?project=${p.id}`);
    expect(activity().focus?.projectId).toBe(p.id);
    expect(activity().revision).toBeGreaterThan(before);

    await json("write_brief", { projectId: p.id, text: "Une femme traverse un désert." });
    const appended = await json<{ characters: number }>("write_brief", { projectId: p.id, text: "Elle trouve un puits.", append: true });
    expect(appended.characters).toBe("Une femme traverse un désert.\n\nElle trouve un puits.".length);

    const ref = await json<{ id: string }>("add_reference", { projectId: p.id, name: "Lina", tag: "character", descriptor: "woman, 30s, red scarf" });
    const seq = await json<{ id: string }>("add_sequence", { projectId: p.id, title: "Le désert" });
    const shot = await json<{ id: string }>("add_shot", { sequenceId: seq.id, action: "Lina marche dans les dunes", durationSec: 5 });
    await json("update_shot", { shotId: shot.id, camera: { scale: "wide" }, referenceIds: [ref.id] });
    await json("set_production", { projectId: p.id, aspectRatio: "21:9" });

    let tree = await json<Summary>("get_project", { projectId: p.id });
    const s = tree.sequences[0].shots[0];
    expect(s.action).toBe("Lina marche dans les dunes");
    expect(s.camera.scale).toBe("wide");
    expect(s.references).toEqual([ref.id]);
    expect(tree.bible[0].descriptor).toBe("woman, 30s, red scarf");
    expect(tree.production.aspectRatio).toBe("21:9");

    // Quote: nothing is created.
    const quote = await json<{ status: string; confirmationToken: string; totalUsd: number; nothingSpent: boolean }>("generate", { shotIds: [shot.id], stage: "sketch" });
    expect(quote.status).toBe("confirmation_required");
    expect(quote.nothingSpent).toBe(true);
    tree = await json<Summary>("get_project", { projectId: p.id });
    expect(tree.sequences[0].shots[0].takes).toHaveLength(0);

    // A token for other arguments, or a made-up one, is refused.
    const wrong = await call("generate", { shotIds: [shot.id], stage: "keyframe", confirmationToken: quote.confirmationToken });
    expect(wrong.isError).toBe(true);
    const made = await call("generate", { shotIds: [shot.id], stage: "sketch", confirmationToken: "nope" });
    expect(made.isError).toBe(true);

    // Those refusals left the real quote intact: confirm it.
    const again = quote;
    const launched = await json<{ status: string; results: { takeId?: string }[] }>("generate", { shotIds: [shot.id], stage: "sketch", confirmationToken: again.confirmationToken });
    expect(launched.status).toBe("launched");
    const takeId = launched.results[0].takeId!;
    expect(takeId).toBeTruthy();
    // Single use.
    expect((await call("generate", { shotIds: [shot.id], stage: "sketch", confirmationToken: again.confirmationToken })).isError).toBe(true);

    // Follow it to completion, then look at it.
    for (let i = 0; i < 100; i++) {
      tree = await json<Summary>("get_project", { projectId: p.id });
      if (tree.sequences[0].shots[0].takes[0]?.status === "completed") break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(tree.sequences[0].shots[0].takes[0]).toMatchObject({ id: takeId, stage: "sketch", status: "completed" });
    const view = await call("view_take", { takeId });
    expect(view.isError).toBeFalsy();
    expect(view.content.some((c) => c.type === "image" && c.mimeType === "image/jpeg")).toBe(true);
  });

  it("reports errors as tool errors", async () => {
    const { call } = await connect();
    const r = await call("get_project", { projectId: "missing" });
    expect(r.isError).toBe(true);
    expect(r.content[0]).toMatchObject({ type: "text", text: "Projet introuvable" });
  });
});

describe("quotes", () => {
  it("are single-use, bound to their arguments, and expire", async () => {
    const { issueQuote, quoteKey, redeemQuote, QUOTE_TTL_MS } = await import("./quotes");
    expect(quoteKey("g", { b: 1, a: [{ y: 2, x: 1 }], c: undefined })).toBe(quoteKey("g", { a: [{ x: 1, y: 2 }], b: 1 }));
    const key = quoteKey("g", { a: 1 });
    const q = issueQuote(key, 0.5, 1000);
    expect(redeemQuote(q.token, quoteKey("g", { a: 2 }), 1000).ok).toBe(false);
    const ok = redeemQuote(issueQuote(key, 0.5, 1000).token, key, 1000);
    expect(ok.ok && ok.quote.usd).toBe(0.5);
    const late = issueQuote(key, 0.5, 1000);
    expect(redeemQuote(late.token, key, 1000 + QUOTE_TTL_MS + 1)).toMatchObject({ ok: false, reason: expect.stringMatching(/expiré/) });
    expect(redeemQuote(late.token, key, 1000).ok).toBe(false);
  });
});
