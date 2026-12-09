import sharp, { type Blend } from "sharp";
import type { BlendMode } from "@/lib/graph/types";

/**
 * Flattens a stack of images into one PNG (server side, local, free).
 * Each layer is resized to its box, mirrored if asked, faded to its opacity,
 * clipped to the frame and blended onto the layers below it.
 */

export interface RenderLayer {
  file: string;
  x: number;
  y: number;
  w: number;
  h: number;
  opacity: number;
  blend: BlendMode;
  flipX: boolean;
}

export interface RenderSpec {
  width: number;
  height: number;
  /** "transparent" or a #rrggbb colour. */
  background: string;
  /** Bottom → top, visible layers only. */
  layers: RenderLayer[];
}

const BLEND: Record<BlendMode, Blend> = {
  normal: "over",
  multiply: "multiply",
  screen: "screen",
  overlay: "overlay",
  darken: "darken",
  lighten: "lighten",
  "soft-light": "soft-light",
  "hard-light": "hard-light",
  difference: "difference",
};

function backgroundOf(bg: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(bg);
  if (!m) return { r: 0, g: 0, b: 0, alpha: 0 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff, alpha: 1 };
}

async function prepareLayer(l: RenderLayer, frameW: number, frameH: number) {
  const w = Math.max(1, Math.round(l.w));
  const h = Math.max(1, Math.round(l.h));
  const left = Math.round(l.x);
  const top = Math.round(l.y);
  // Part of the layer inside the frame (a layer may hang over an edge).
  const sx = Math.max(0, -left);
  const sy = Math.max(0, -top);
  const ex = Math.min(w, frameW - left);
  const ey = Math.min(h, frameH - top);
  if (ex <= sx || ey <= sy || l.opacity <= 0) return null;

  let img = sharp(l.file, { failOn: "none" }).rotate().ensureAlpha().resize(w, h, { fit: "fill" });
  if (l.flipX) img = img.flop();
  let buf = await img.png().toBuffer();
  if (l.opacity < 1) {
    // dest-in keeps the layer where the 1×1 tile is opaque: its alpha × opacity.
    const a = Math.round(255 * l.opacity);
    buf = await sharp(buf)
      .composite([{ input: Buffer.from([255, 255, 255, a]), raw: { width: 1, height: 1, channels: 4 }, tile: true, blend: "dest-in" }])
      .png()
      .toBuffer();
  }
  if (sx > 0 || sy > 0 || ex < w || ey < h) {
    buf = await sharp(buf).extract({ left: sx, top: sy, width: ex - sx, height: ey - sy }).png().toBuffer();
  }
  return { input: buf, left: Math.max(0, left), top: Math.max(0, top), blend: BLEND[l.blend] ?? "over" };
}

export async function renderComposition(spec: RenderSpec): Promise<Buffer> {
  const width = Math.round(spec.width);
  const height = Math.round(spec.height);
  const parts = [];
  for (const l of spec.layers) {
    const p = await prepareLayer(l, width, height);
    if (p) parts.push(p);
  }
  const base = sharp({ create: { width, height, channels: 4, background: backgroundOf(spec.background) } });
  // Composited one by one so each blend applies to everything below it.
  let out = await base.png().toBuffer();
  for (const p of parts) out = await sharp(out).composite([p]).png().toBuffer();
  return out;
}
