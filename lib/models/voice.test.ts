import { describe as group, expect, it } from "vitest";
import { unitPrice } from "@/lib/atlas/catalog";
import { CatalogModelSchema, ModelInputSchemaSchema } from "@/lib/atlas/schemas";
import { estimateCostUsd } from "@/lib/cost/estimate";
import { classify, describe, entryFromDescriptor, parseLiteral, voicesOf } from "./catalog-adapter";
import fixtures from "./fixtures/atlas-schemas.json";

/** Real Atlas schemas of voice models (catalog + Input), saved on 2026-12-16. */
function build(id: string) {
  const f = (fixtures as Record<string, { catalog: unknown; input: unknown }>)[id];
  const m = CatalogModelSchema.parse(f.catalog);
  return describe(m, ModelInputSchemaSchema.parse(f.input), unitPrice(m));
}
const g = { prompt: "[whispers] Il était une fois…", voice: "Laura", seed: 7 };

group("voice off models (real schemas)", () => {
  it("reads Atlas's Python-literal voice descriptions", () => {
    expect(parseLiteral(`{'a': {'name': 'Ann\\'s', 'ok': True, 'n': None, 'k': [1, -2.5, "x"]}}`)).toEqual({
      a: { name: "Ann's", ok: true, n: null, k: [1, -2.5, "x"] },
    });
    expect(parseLiteral(`{"a": false}`)).toEqual({ a: false });
    expect(() => parseLiteral("{'a': os.system('x')}")).toThrow();
  });

  it("classifies text to speech, not music, effects or transcription", () => {
    const tts = ["elevenlabs/v4/text-to-speech", "minimax/speech-2.8-hd", "xai/tts-v1", "google/gemini-3.1-flash-tts", "alibaba/qwen-audio-3.1-tts-plus/text-to-speech"];
    for (const model of tts) expect(classify({ model, type: "Audio" }), model).toBe("tts");
    const others = [
      "elevenlabs/sfx-v3/text-to-sound-effects",
      "elevenlabs/music-v2.5/text-to-music",
      "minimax/lyrics-generation",
      "bytedance/seed-asr-2.0",
      "xai/stt-v1",
      "bytedance/seed-audio-1.5/text-to-audio",
      "kwaivgi/kling-v4.0/custom-voice",
    ];
    for (const model of others) expect(classify({ model, type: "Audio" }), model).toBeNull();
  });

  it("ElevenLabs v4: priced per 1,000 characters, its 21 voices with samples, text + voice + seed", () => {
    const d = build("elevenlabs/v4/text-to-speech");
    expect(d).toMatchObject({ kind: "tts", endpoint: "generateAudio", pricing: { unit: "kchar", usd: 0.08 } });
    expect(d).not.toHaveProperty("priceUnitAssumed");
    const e = entryFromDescriptor(d);
    expect(e.voices).toHaveLength(21);
    expect(e.defaultVoice).toBe("Roger");
    expect(e.voices!.find((v) => v.id === "Laura")).toMatchObject({ name: "Laura", gender: "female" });
    expect(e.voices!.every((v) => v.preview?.startsWith("https://static.atlascloud.ai/"))).toBe(true);
    expect(e.mapInputs(g)).toEqual({ text: g.prompt, voice: "Laura", seed: 7 });
    // A voice the schema does not list is never sent: the model's default reads.
    expect(e.mapInputs({ ...g, voice: "Inconnue" })).toEqual({ text: g.prompt, seed: 7 });
  });

  it("ElevenLabs v3: voices are ids, named from the schema", () => {
    const e = entryFromDescriptor(build("elevenlabs/v3/text-to-speech"));
    const bella = e.voices!.find((v) => v.name === "Bella")!;
    expect(bella.id).toBe("hpp4J3VqNfWAUOO0d1Us");
    expect(e.defaultVoice).toBe(bella.id);
    expect(e.mapInputs({ prompt: "Bonjour", voice: bella.id })).toEqual({ text: "Bonjour", voice: bella.id });
  });

  it("MiniMax 2.8 HD: unit given by the catalog, 15 voices", () => {
    const e = entryFromDescriptor(build("minimax/speech-2.8-hd"));
    expect(e.pricing).toEqual({ unit: "kchar", usd: 0.07 });
    expect(e.voices).toHaveLength(15);
    expect(e.mapInputs({ prompt: "Salut (laughs)", voice: e.voices![1].id })).toEqual({ text: "Salut (laughs)", voice: e.voices![1].id });
  });

  it("xAI: voice_id field, required language sent with its default, samples outside Atlas dropped", () => {
    const e = entryFromDescriptor(build("xai/tts-v1"));
    const eve = e.voices!.find((v) => v.id === "eve")!;
    expect(eve.name).toBe("Eve");
    expect(eve.preview).toBeUndefined(); // hosted on data.x.ai: not fetched
    expect(e.voices!.some((v) => v.preview)).toBe(true);
    expect(e.mapInputs({ prompt: "Hello", voice: "rex" })).toEqual({ text: "Hello", voice_id: "rex", language: "auto" });
  });

  it("a voice field without a list is refused (never guessed)", () => {
    expect(voicesOf({ type: "string" })).toEqual([]);
  });

  it("estimates on the length of the text", () => {
    const model = { pricing: { unit: "kchar" as const, usd: 0.08 } };
    expect(estimateCostUsd(model, { chars: 2500 })).toBe(0.2);
    expect(estimateCostUsd(model, { chars: 2500, variants: 3 })).toBe(0.6);
    expect(estimateCostUsd(model, { chars: 0 })).toBe(0);
  });
});
