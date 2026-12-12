import { execFileSync } from "node:child_process";
import os from "node:os";
import QRCode from "qrcode";
import { handle, json } from "@/lib/api/http";
import { NIKKA_HOST, bonjourActive } from "@/lib/network/bonjour";

const PRIVATE = /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/;

/**
 * The Mac's Bonjour name ("Mac-de-Kamil.local"): the phone finds it on the Wi-Fi
 * whatever IP the router gives the Mac, so the address never changes.
 */
function bonjourName(): string | null {
  if (process.platform === "darwin") {
    try {
      const name = execFileSync("scutil", ["--get", "LocalHostName"], { encoding: "utf8", timeout: 2000 }).trim();
      if (/^[A-Za-z0-9-]+$/.test(name)) return `${name}.local`;
    } catch {
      // Fall back to the host name below.
    }
  }
  const host = os.hostname();
  return /^[A-Za-z0-9-]+\.local$/.test(host) ? host : null;
}

const qr = (url: string) => QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#000000", light: "#ffffff" } });

/**
 * Where the phone (same Wi-Fi) reaches this NIKKA, each with a QR code: the fixed
 * address first (nikka.local when announced, else the Mac's own Bonjour name), then
 * the IP addresses (fallback when a network blocks Bonjour).
 * No access code: anyone on the network can open NIKKA (the user's choice).
 */
export const GET = handle(async (req: Request) => {
  const port = new URL(req.url).port || "3000";
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address)
    // Home and office networks first.
    .sort((a, b) => Number(!PRIVATE.test(a)) - Number(!PRIVATE.test(b)));
  const name = ips.length === 0 ? null : bonjourActive() ? NIKKA_HOST : bonjourName();
  const link = (host: string) => `http://${host}:${port}/storyboard`;
  const urls = await Promise.all(ips.map(async (ip) => ({ url: link(ip), qr: await qr(link(ip)) })));
  const stable = name ? { url: link(name), qr: await qr(link(name)) } : null;
  return json({ stable, urls });
});
