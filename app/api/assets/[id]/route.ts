import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAssetsDir } from "@/lib/atlas/config";
import { handle, notFound } from "@/lib/api/http";

type Ctx = { params: Promise<{ id: string }> };

const TYPES: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac", ".ogg": "audio/ogg", ".opus": "audio/opus", ".aac": "audio/aac",
};

/** `?download=name`: saved under that name (its extension is the file's own). */
function disposition(req: Request, file: string): Record<string, string> {
  const asked = new URL(req.url).searchParams.get("download");
  if (asked === null) return {};
  const base = asked.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[\u0000-\u001f"\\/:*?<>|]+/g, " ").trim().slice(0, 120) || "nikka";
  const name = `${base}${path.extname(file).toLowerCase()}`;
  const ascii = name.replace(/[^\x20-\x7e]/g, "_");
  return { "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}` };
}

/**
 * Serves a locally stored asset (never an Atlas URL). Supports byte ranges,
 * which Safari requires to play video.
 */
export const GET = handle(async (req: Request, { params }: Ctx) => {
  const { id } = await params;
  const asset = getDb().select().from(schema.assets).where(eq(schema.assets.id, id)).get();
  if (!asset) return notFound("Média");
  const file = path.resolve(asset.path);
  if (!file.startsWith(getAssetsDir() + path.sep)) return notFound("Média");
  const info = await stat(file).catch(() => null);
  if (!info) return notFound("Fichier");

  const headers: Record<string, string> = {
    "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=31536000, immutable",
    ...disposition(req, file),
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = info.size;
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    const body = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
    return new Response(body, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const body = Readable.toWeb(createReadStream(file)) as ReadableStream;
  return new Response(body, { headers: { ...headers, "Content-Length": String(info.size) } });
});
