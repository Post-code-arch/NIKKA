import os from "node:os";
import QRCode from "qrcode";
import { handle, json } from "@/lib/api/http";

/**
 * Addresses where the phone (same Wi-Fi) reaches this NIKKA, each with a QR code.
 * No access code: anyone on the network can open NIKKA (the user's choice).
 */
export const GET = handle(async (req: Request) => {
  const port = new URL(req.url).port || "3000";
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address)
    // Home and office networks first (192.168.x, 10.x, 172.16-31.x).
    .sort((a, b) => Number(!/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a)) - Number(!/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(b)));
  const urls = await Promise.all(
    ips.map(async (ip) => {
      const url = `http://${ip}:${port}/storyboard`;
      return { url, qr: await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#000000", light: "#ffffff" } }) };
    }),
  );
  return json({ urls });
});
