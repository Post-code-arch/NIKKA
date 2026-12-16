import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { deflateSync } from "node:zlib";
import type { CatalogModel, PredictionData } from "./schemas";

/**
 * Mock Atlas backend (NIKKA_MOCK_ATLAS=1).
 * Stateless: the prediction id encodes kind, creation time and a seed, so any
 * process (route handler, poller, script) can answer for it.
 */

const execFileAsync = promisify(execFile);

export const MOCK_SCHEME = "mock://";

function delayMs(kind: "image" | "video" | "audio"): number {
  const env = process.env.NIKKA_MOCK_DELAY_MS;
  if (env !== undefined && !Number.isNaN(Number(env))) return Number(env);
  return kind === "video" ? 4000 : 2000;
}

type MockKind = "image" | "video" | "audio" | "cutout" | "layers";

export function mockSubmit(kind: "image" | "video" | "audio", body: Record<string, unknown>): string {
  const seed = createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 8);
  // Cutouts and decompositions answer with transparent images (and layer boxes).
  const model = String(body.model ?? "");
  const k: MockKind = /remove-background/.test(model) ? "cutout" : /layer-decomposition/.test(model) ? "layers" : kind;
  return `mock-${k}-${Date.now()}-${seed}-${randomBytes(3).toString("hex")}`;
}

/** Fake decomposition of a 512×288 image: a base and three layers, each with its box. */
export const MOCK_LAYERS = [
  { name: "sujet", description: "silhouette au centre gauche", box: [40, 30, 210, 270] },
  { name: "logo", description: "pastille en haut à droite", box: [330, 40, 470, 120] },
  { name: "objet", description: "forme posée en bas à droite", box: [280, 170, 480, 270] },
] as const;

export function mockPrediction(id: string): PredictionData {
  const m = /^mock-(image|video|audio|cutout|layers)-(\d+)-([0-9a-f]+)-/.exec(id);
  if (!m) return { id, status: "failed", error: "Unknown mock prediction id" };
  const kind = m[1] as MockKind;
  const created = Number(m[2]);
  if (Date.now() - created < delayMs(kind === "video" ? "video" : kind === "audio" ? "audio" : "image")) return { id, status: "processing" };
  if (kind === "layers") {
    return {
      id,
      model: "mock/layer-decomposition",
      status: "completed",
      outputs: [0, 1, 2, 3].map((i) => `${MOCK_SCHEME}layers/${m[3]}-${i}.png`),
      layers: [
        { z_index: 0 },
        ...MOCK_LAYERS.map((l, i) => ({ z_index: i + 1, name: l.name, description: l.description, bounding_box: { absolute: [...l.box] } })),
      ],
    };
  }
  const ext = kind === "video" ? "mp4" : kind === "audio" ? "wav" : "png";
  return {
    id,
    model: `mock/${kind}`,
    status: "completed",
    outputs: [`${MOCK_SCHEME}${kind}/${m[3]}.${ext}`],
  };
}

export function mockUpload(fileName: string): string {
  return `${MOCK_SCHEME}upload/${randomBytes(6).toString("hex")}/${fileName}`;
}

// --- Fake media --------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Diagonal gradient PNG whose colors derive from the seed. */
export function makeMockPng(seedHex: string, width = 512, height = 288): Buffer {
  const s = parseInt(seedHex.slice(0, 6).padEnd(6, "0"), 16);
  const c1 = [(s >> 16) & 0xff, (s >> 8) & 0xff, s & 0xff];
  const c2 = [255 - c1[0], 255 - c1[1], 255 - c1[2]];
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const t = (x / width + y / height) / 2;
      for (let ch = 0; ch < 3; ch++) {
        raw[row + 1 + x * 3 + ch] = Math.round(c1[ch] * (1 - t) + c2[ch] * t);
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Short test-pattern MP4 rendered with ffmpeg (required server-side anyway). */
export async function makeMockMp4(seedHex: string): Promise<Buffer> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "nikka-mock-"));
  const out = path.join(dir, `${seedHex}.mp4`);
  try {
    await execFileAsync(process.env.FFMPEG_PATH ?? "ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24:duration=2",
      "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "ultrafast",
      out,
    ]);
    return await readFile(out);
  } catch (err) {
    throw new Error(`Mock video needs ffmpeg on PATH (or FFMPEG_PATH): ${String(err)}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * A fake voice: a short WAV (16-bit mono) of soft syllable-like blips whose
 * pitch derives from the seed. Silent enough to sit in a test, audible enough
 * to check that playback works.
 */
export function makeMockWav(seedHex: string, seconds = 2.4, rate = 22050): Buffer {
  const s = parseInt(seedHex.slice(0, 6).padEnd(6, "0"), 16);
  const pitch = 140 + (s % 120);
  const n = Math.round(seconds * rate);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    // Syllables: ~5 per second, each a short swell; a falling contour over the phrase.
    const syll = Math.max(0, Math.sin(Math.PI * ((t * 5) % 1)));
    const contour = 1 - 0.25 * (t / seconds);
    const f = pitch * contour * (1 + 0.04 * Math.sin(2 * Math.PI * 3 * t));
    const v = 0.22 * syll * syll * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t));
    const fade = Math.min(1, t / 0.05, (seconds - t) / 0.08);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * fade)) * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36, "ascii");
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Transparent PNG with one soft shape (a fake cutout or layer). */
async function makeMockRgba(seedHex: string, width: number, height: number, shape: "ellipse" | "rect"): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  const s = parseInt(seedHex.slice(0, 6).padEnd(6, "0"), 16);
  const color = `rgb(${(s >> 16) & 0xff},${(s >> 8) & 0xff},${s & 0xff})`;
  const body =
    shape === "ellipse"
      ? `<ellipse cx="${width / 2}" cy="${height / 2}" rx="${width * 0.35}" ry="${height * 0.42}" fill="${color}"/>`
      : `<rect x="${width * 0.08}" y="${height * 0.08}" width="${width * 0.84}" height="${height * 0.84}" rx="${Math.min(width, height) * 0.2}" fill="${color}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function fetchMockMedia(url: string): Promise<{ data: Buffer; contentType: string }> {
  const rest = url.slice(MOCK_SCHEME.length);
  const [kind, file] = rest.split("/");
  const seed = (file ?? "").split(".")[0] || "808080";
  if (kind === "image") return { data: makeMockPng(seed), contentType: "image/png" };
  if (kind === "cutout") return { data: await makeMockRgba(seed, 512, 288, "ellipse"), contentType: "image/png" };
  if (kind === "layers") {
    const [hex, index] = seed.split("-");
    const i = Number(index);
    if (!i) return { data: makeMockPng(hex), contentType: "image/png" };
    const [x1, y1, x2, y2] = MOCK_LAYERS[i - 1]?.box ?? [0, 0, 64, 64];
    const shift = (i * 0x3a7b11).toString(16).padStart(6, "0");
    return { data: await makeMockRgba(shift, x2 - x1, y2 - y1, i === 1 ? "ellipse" : "rect"), contentType: "image/png" };
  }
  if (kind === "video") return { data: await makeMockMp4(seed), contentType: "video/mp4" };
  if (kind === "audio") return { data: makeMockWav(seed), contentType: "audio/wav" };
  throw new Error(`Cannot download mock url ${url}`);
}

// --- Mock catalog --------------------------------------------------------------

const MOCK_SCHEMAS: Record<string, unknown> = {
  "mock/text-to-image": {
    components: {
      schemas: {
        Input: {
          type: "object",
          required: ["prompt"],
          properties: {
            prompt: { type: "string" },
            size: { type: "string", default: "1024*1024", enum: ["1024*1024", "1280*720"] },
            seed: { type: "integer", default: -1 },
          },
        },
      },
    },
  },
  "mock/image-to-video": {
    components: {
      schemas: {
        Input: {
          type: "object",
          required: ["prompt", "image"],
          properties: {
            prompt: { type: "string" },
            image: { type: "string", description: "Start frame URL" },
            duration: { type: "integer", default: 5, enum: [5, 10] },
          },
        },
      },
    },
  },
};

export const MOCK_CATALOG: CatalogModel[] = [
  {
    model: "mock/text-to-image",
    type: "Image",
    displayName: "Mock Text-to-Image",
    schema: `${MOCK_SCHEME}schema/mock/text-to-image`,
    display_console: true,
    price: { actual: { base_price: "0.003", unit: "image" } },
  },
  {
    model: "mock/image-to-video",
    type: "Video",
    displayName: "Mock Image-to-Video",
    schema: `${MOCK_SCHEME}schema/mock/image-to-video`,
    display_console: true,
    price: { actual: { base_price: "0.01", unit: "second" } },
  },
  {
    model: "mock/llm",
    type: "Text",
    displayName: "Mock LLM",
    display_console: true,
    price: { actual: { input_price: "0", output_price: "0" } },
  },
];

export function mockSchema(url: string): unknown {
  const id = url.slice(`${MOCK_SCHEME}schema/`.length);
  const s = MOCK_SCHEMAS[id];
  if (!s) throw new Error(`No mock schema for ${id}`);
  return s;
}
