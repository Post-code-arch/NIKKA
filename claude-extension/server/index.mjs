#!/usr/bin/env node
/**
 * NIKKA for the Claude app: a bridge between the app (MCP over stdio) and the
 * NIKKA server on this Mac (MCP over HTTP, /api/mcp). No dependency, no logic:
 * every tool lives in NIKKA. When NIKKA is not running, the bridge still
 * introduces itself (from snapshot.json, written when this extension was
 * downloaded) and, on the first tool call, starts NIKKA (NIKKA.command).
 *
 * stdout carries only JSON-RPC, one message per line; logs go to stderr.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const NIKKA_URL = (process.env.NIKKA_URL || "http://localhost:3000").replace(/\/+$/, "");
const NIKKA_DIR = process.env.NIKKA_DIR || path.join(process.env.HOME || "", "NIKKA");
const ENDPOINT = `${NIKKA_URL}/api/mcp`;
/** How long a tool call waits for NIKKA to start (its first start builds the app). */
const START_WAIT_MS = Number(process.env.NIKKA_START_WAIT_MS || 50_000);

const log = (...a) => console.error("[nikka]", ...a);
const snapshot = (() => {
  try {
    return JSON.parse(readFileSync(path.join(here, "snapshot.json"), "utf8"));
  } catch {
    return { protocolVersion: "2025-06-18", serverInfo: { name: "nikka", version: "0.0.0" }, instructions: "", tools: [] };
  }
})();

/** The protocol version agreed at initialize, sent back on every later request. */
let protocolVersion = null;
let pending = 0;
let closing = false;

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const error = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });

class Down extends Error {}

/** One JSON-RPC message to NIKKA; its answer (or null for a notification). */
async function post(msg, timeoutMs = 10 * 60_000) {
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  if (protocolVersion) headers["mcp-protocol-version"] = protocolVersion;
  let res;
  try {
    res = await fetch(ENDPOINT, { method: "POST", headers, body: JSON.stringify(msg), signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    if (e?.name === "TimeoutError") throw e;
    throw new Down(String(e?.cause?.code || e?.message || e));
  }
  if (res.status === 202) return null;
  const type = res.headers.get("content-type") || "";
  const body = await res.text();
  if (type.includes("text/event-stream")) {
    // Not expected (NIKKA answers in JSON), but read the last message of a stream all the same.
    const data = body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).filter(Boolean);
    return data.length ? JSON.parse(data[data.length - 1]) : null;
  }
  if (!body) {
    if (!res.ok) throw new Error(`NIKKA a répondu ${res.status}`);
    return null;
  }
  return JSON.parse(body);
}

async function up() {
  try {
    const res = await fetch(`${NIKKA_URL}/api/mcp/activity`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

let starting = null;
/** Starts NIKKA with its launcher (macOS) and waits for it; false if it did not come up in time. */
function startNikka() {
  starting ??= (async () => {
    const launcher = path.join(NIKKA_DIR, "NIKKA.command");
    if (process.platform !== "darwin" || !existsSync(launcher)) return false;
    log("NIKKA is not running: starting", launcher);
    spawn("open", [launcher], { detached: true, stdio: "ignore" }).unref();
    const until = Date.now() + START_WAIT_MS;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 1500));
      if (await up()) return true;
    }
    return false;
  })().finally(() => {
    starting = null;
  });
  return starting;
}

const offline = () =>
  process.platform === "darwin" && existsSync(path.join(NIKKA_DIR, "NIKKA.command"))
    ? "NIKKA démarre sur le Mac (la première fois, ça prend une ou deux minutes) : réessaie dans un instant."
    : `NIKKA ne répond pas à ${NIKKA_URL}. Lance-le sur le Mac (double-clic sur NIKKA.command), puis réessaie.`;

/** What the bridge answers itself while NIKKA is down. */
function answerOffline(msg) {
  const { id, method, params } = msg;
  if (method === "initialize") {
    const asked = params?.protocolVersion;
    protocolVersion = asked && (snapshot.supportedProtocolVersions || []).includes(asked) ? asked : snapshot.protocolVersion;
    return send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: snapshot.serverInfo,
        instructions: snapshot.instructions,
      },
    });
  }
  if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: snapshot.tools } });
  if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
  if (method === "tools/call") return send({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: offline() }] } });
  return error(id, -32601, `Méthode indisponible tant que NIKKA est arrêté : ${method}`);
}

async function handle(msg) {
  const isRequest = msg && typeof msg === "object" && "id" in msg && typeof msg.method === "string";
  if (isRequest && msg.method === "initialize") protocolVersion = null;
  try {
    let answer;
    try {
      answer = await post(msg);
    } catch (e) {
      if (!(e instanceof Down) || !isRequest) throw e;
      if (msg.method === "tools/call" && (await startNikka())) answer = await post(msg);
      else return answerOffline(msg);
    }
    if (isRequest && msg.method === "initialize" && answer?.result?.protocolVersion) protocolVersion = answer.result.protocolVersion;
    if (answer) send(answer);
  } catch (e) {
    log("error", e);
    if (isRequest) error(msg.id, -32603, e?.name === "TimeoutError" ? "NIKKA n'a pas répondu à temps." : `NIKKA : ${e?.message || e}`);
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return error(null, -32700, "JSON invalide");
  }
  pending++;
  void handle(msg).finally(() => {
    pending--;
    if (closing && pending === 0) process.exit(0);
  });
});
rl.on("close", () => {
  closing = true;
  if (pending === 0) process.exit(0);
});
log(`bridge to ${ENDPOINT}`);
