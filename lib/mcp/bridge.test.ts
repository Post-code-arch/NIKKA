import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { unzipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The extension as the Claude app runs it: the .mcpb is built, unpacked, and its
 * bridge started with node, talking JSON-RPC over stdio to a real HTTP server
 * serving /api/mcp, then to nothing (NIKKA stopped).
 */

let dir: string;
let ext: string;
let httpServer: http.Server;
let nikkaUrl: string;
let manifest: Record<string, unknown> & { server: { entry_point: string }; tools: { name: string }[] };

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "nikka-bridge-"));
  process.env.NIKKA_MOCK_ATLAS = "1";
  process.env.NIKKA_DB_PATH = path.join(dir, "t.db");
  process.env.NIKKA_ASSETS_DIR = path.join(dir, "assets");

  const { POST } = await import("@/app/api/mcp/route");
  httpServer = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const out = await POST(new Request(`http://localhost${req.url}`, { method: req.method, headers, body: Buffer.concat(chunks) }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  });
  await new Promise<void>((r) => httpServer.listen(0, "127.0.0.1", r));
  nikkaUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;

  const { buildExtension } = await import("./extension");
  const files = unzipSync(await buildExtension("http://localhost:3000/api/mcp/extension"));
  ext = path.join(dir, "ext");
  for (const [name, data] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(ext, name)), { recursive: true });
    await writeFile(path.join(ext, name), data);
  }
  manifest = JSON.parse(Buffer.from(files["manifest.json"]).toString("utf8"));
});

afterAll(async () => {
  await new Promise((r) => httpServer.close(r));
  await rm(dir, { recursive: true, force: true });
});

/** Starts the bridge; rpc() sends a request and resolves with its answer. */
function bridge(url: string) {
  const child: ChildProcessWithoutNullStreams = spawn(process.execPath, [path.join(ext, manifest.server.entry_point)], {
    env: { ...process.env, NIKKA_URL: url, NIKKA_DIR: path.join(dir, "nowhere") },
  });
  const waiting = new Map<number, (m: Record<string, unknown>) => void>();
  const lines: string[] = [];
  createInterface({ input: child.stdout }).on("line", (line) => {
    lines.push(line);
    const m = JSON.parse(line);
    waiting.get(m.id)?.(m);
  });
  let next = 1;
  const rpc = (method: string, params?: unknown) =>
    new Promise<{ result?: Record<string, unknown>; error?: { message: string } }>((resolve) => {
      const id = next++;
      waiting.set(id, resolve as (m: Record<string, unknown>) => void);
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  const notify = (method: string) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method })}\n`);
  const close = () => new Promise((r) => (child.once("exit", r), child.stdin.end()));
  return { rpc, notify, close, lines };
}

const init = { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-ai", version: "0" } };

describe("Claude app extension", () => {
  it("is a valid MCPB 0.3 manifest pointing at the bundled bridge", () => {
    expect(manifest).toMatchObject({
      manifest_version: "0.3",
      name: "nikka",
      server: { type: "node", entry_point: "server/index.mjs", mcp_config: { command: "node", args: ["${__dirname}/server/index.mjs"] } },
      user_config: { nikka_url: { default: "http://localhost:3000" }, nikka_dir: { type: "directory" } },
    });
    expect(manifest.tools.length).toBe(17);
  });

  it("forwards to NIKKA when it runs", async () => {
    const b = bridge(nikkaUrl);
    const hello = await b.rpc("initialize", init);
    expect(hello.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "nikka" } });
    expect(String(hello.result?.instructions)).toMatch(/quoted first/);
    b.notify("notifications/initialized");
    const list = await b.rpc("tools/list");
    expect((list.result?.tools as unknown[]).length).toBe(17);
    const created = await b.rpc("tools/call", { name: "create_project", arguments: { name: "Via le pont" } });
    expect(created.result?.isError).toBeFalsy();
    const projects = await b.rpc("tools/call", { name: "list_projects", arguments: {} });
    expect(JSON.stringify(projects.result)).toContain("Via le pont");
    await b.close();
    // Nothing but JSON-RPC on stdout.
    expect(b.lines.every((l) => JSON.parse(l).jsonrpc === "2.0")).toBe(true);
  });

  it("still introduces NIKKA when it is stopped, and says so on a tool call", async () => {
    const b = bridge("http://127.0.0.1:9");
    const hello = await b.rpc("initialize", init);
    expect(hello.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "nikka" }, capabilities: { tools: {} } });
    expect(String(hello.result?.instructions)).toMatch(/quoted first/);
    b.notify("notifications/initialized");
    const list = await b.rpc("tools/list");
    expect((list.result?.tools as { name: string }[]).map((t) => t.name)).toContain("generate");
    const call = await b.rpc("tools/call", { name: "list_projects", arguments: {} });
    expect(call.result).toMatchObject({ isError: true });
    expect(JSON.stringify(call.result)).toMatch(/ne répond pas/);
    await b.close();
  });
});
