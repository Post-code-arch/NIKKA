import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import os from "node:os";

/**
 * NIKKA's address on the Wi-Fi: http://nikka.local:3000. The phone types it once,
 * nothing to do on the Mac. On macOS the server announces the name over Bonjour
 * (`dns-sd -P`, built in) and follows the Mac's IP when the router changes it.
 */
export const NIKKA_HOST = "nikka.local";

const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** The Mac's address on the local network: a private IPv4, Wi-Fi/Ethernet first. */
export function pickLanIp(interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>): string | null {
  const candidates = Object.entries(interfaces)
    .flatMap(([name, infos]) => (infos ?? []).map((i) => ({ name, ...i })))
    .filter((i) => i.family === "IPv4" && !i.internal && PRIVATE.test(i.address))
    // en0/en1 (Wi-Fi, Ethernet) before VPNs, bridges and virtual machines.
    .sort((a, b) => Number(!/^en\d/.test(a.name)) - Number(!/^en\d/.test(b.name)));
  return candidates[0]?.address ?? null;
}

/** `dns-sd -P`: registers a web service and the host record nikka.local → ip. */
export function proxyArgs(ip: string, port: number): string[] {
  return ["-P", "NIKKA", "_http._tcp", "local", String(port), NIKKA_HOST, ip, "path=/storyboard"];
}

type State = { child: ChildProcess | null; ip: string | null; port: number | null };
const g = globalThis as typeof globalThis & { __nikkaBonjour?: State };

/** True while nikka.local is announced on the network. */
export function bonjourActive(): boolean {
  const s = g.__nikkaBonjour;
  return !!s?.child && s.child.exitCode === null && !s.child.killed;
}

/** Starts the announcement (macOS only; NIKKA_BONJOUR=0 turns it off). Idempotent. */
export function startBonjour(): void {
  if (process.platform !== "darwin" || process.env.NIKKA_BONJOUR === "0" || g.__nikkaBonjour) return;
  const state: State = { child: null, ip: null, port: null };
  g.__nikkaBonjour = state;
  // A previous NIKKA killed abruptly may have left its announcement running.
  try {
    execFileSync("pkill", ["-f", "dns-sd -P NIKKA _http._tcp"], { stdio: "ignore" });
  } catch {
    // None left over.
  }
  const sync = () => {
    const ip = pickLanIp(os.networkInterfaces());
    const port = Number(process.env.PORT) || 3000;
    const alive = state.child && state.child.exitCode === null && !state.child.killed;
    if (alive && ip === state.ip && port === state.port) return;
    state.child?.kill();
    state.child = null;
    state.ip = ip;
    state.port = port;
    if (!ip) return; // Not on a network: retry at the next check.
    const child = spawn("dns-sd", proxyArgs(ip, port), { stdio: "ignore" });
    child.on("error", () => {
      if (state.child === child) state.child = null;
    });
    state.child = child;
  };
  sync();
  // The IP changes when the Mac reconnects or the router hands out another one.
  setInterval(sync, 15_000).unref();
  process.once("exit", () => state.child?.kill());
}
