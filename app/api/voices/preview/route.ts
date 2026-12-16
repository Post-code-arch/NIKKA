import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { handle, json, notFound } from "@/lib/api/http";
import { getAssetsDir } from "@/lib/atlas/config";
import { makeMockWav } from "@/lib/atlas/mock";
import { ensureProxy } from "@/lib/atlas/http";
import { VOICE_PREVIEW_HOST } from "@/lib/models/catalog-adapter";
import { getModel } from "@/lib/models/registry";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".flac": "audio/flac" };

/**
 * A voice's free sample (published by Atlas with the model's schema), so the
 * voice can be heard before paying for anything. Fetched by the server (never
 * from the browser) and kept next to the assets.
 */
export const GET = handle(async (req: Request) => {
  const params = new URL(req.url).searchParams;
  const model = getModel(params.get("model") ?? "");
  const voice = model?.voices?.find((v) => v.id === params.get("voice"));
  if (!voice?.preview) return notFound("Extrait de voix");
  // Mock voices (NIKKA_MOCK_ATLAS=1): a short local sample, different for each voice.
  if (model?.mock && voice.preview.startsWith("mock://")) {
    const seed = createHash("sha256").update(voice.id).digest("hex");
    return new Response(new Uint8Array(makeMockWav(seed, 1.2)), { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
  }
  const url = new URL(voice.preview);
  if (url.protocol !== "https:" || url.hostname !== VOICE_PREVIEW_HOST) return notFound("Extrait de voix");
  const ext = TYPES[path.extname(url.pathname).toLowerCase()] ? path.extname(url.pathname).toLowerCase() : ".mp3";
  const dir = path.join(path.dirname(getAssetsDir()), "voice-previews");
  const file = path.join(dir, `${createHash("sha256").update(url.href).digest("hex").slice(0, 32)}${ext}`);
  let data = await readFile(file).catch(() => null);
  if (!data) {
    await ensureProxy();
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!res?.ok) return json({ error: "Extrait indisponible pour le moment" }, { status: 502 });
    data = Buffer.from(await res.arrayBuffer());
    await mkdir(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, data);
    await rename(tmp, file);
  }
  return new Response(new Uint8Array(data), { headers: { "Content-Type": TYPES[ext], "Cache-Control": "private, max-age=86400" } });
});
