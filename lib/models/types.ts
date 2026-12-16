import type { CameraCapabilities } from "@/lib/camera/phrasing";

/**
 * cutout: background removal · layers: layer decomposition (one image in, positioned layers out) ·
 * tts: text to speech (a voice reads a text).
 */
export type ModelKind = "t2i" | "i2i" | "t2v" | "i2v" | "v2v" | "r2v" | "cutout" | "layers" | "tts" | "llm";

/** A voice offered by a text-to-speech model (from its schema). */
export interface Voice {
  /** Value sent to the model. */
  id: string;
  name: string;
  language?: string;
  gender?: string;
  /** Free sample published by Atlas (played through NIKKA's server, never from the browser). */
  preview?: string;
}
export type ModelTier = "sketch" | "draft" | "quality";
export type PricingUnit = "image" | "second" | "request" | "kchar";
export type GenerationEndpoint = "generateImage" | "generateVideo" | "generateAudio";

/** NIKKA-side inputs, mapped to each model's own schema by `mapInputs`. */
export interface GenericInputs {
  prompt: string;
  negativePrompt?: string;
  seed?: number;
  /** Temporary Atlas URLs (uploaded just before submission). */
  referenceImageUrls?: string[];
  startImageUrl?: string;
  /** Video to transform (video → video). */
  sourceVideoUrl?: string;
  /** Reference videos (reference → video: motion, style, edit, extension). */
  referenceVideoUrls?: string[];
  endImageUrl?: string;
  durationSec?: number;
  aspectRatio?: string;
  /** Definition picked in the node (1K/2K/4K, 720p…). */
  resolution?: string;
  quality?: string;
  /** The one image a cutout / decomposition works on. */
  sourceImageUrl?: string;
  /** Decomposition: most outputs (base + layers). */
  layerCount?: number;
  /** Text to speech: the voice (one of the model's voices). */
  voice?: string;
}

export type { CameraCapabilities };

/** PRD §4. Every entry must be verified against the model's published schema. */
export interface ModelEntry {
  id: string;
  label: string;
  kind: ModelKind;
  maxReferenceImages?: number;
  /** Reference → video models that also take videos as references. */
  maxReferenceVideos?: number;
  supportsStartEndFrames?: boolean;
  supportsSeed?: boolean;
  supportsNegativePrompt?: boolean;
  durations?: number[];
  /** Decomposition: most outputs it can return (base + layers). */
  maxLayers?: number;
  /** Text to speech: the voices it offers, and the one it uses by default. */
  voices?: Voice[];
  defaultVoice?: string;
  /** The model takes a duration input. Without one, a video edit keeps the source's length. */
  supportsDuration?: boolean;
  /** Its duration can follow the input video (-1): editing a video keeps its length. */
  autoDuration?: boolean;
  /** Format / definition / quality offered by the model (from its schema). */
  options?: import("./options").ModelOptions;
  /** Learned real unit price per definition/quality ("2K", "4k", "1080p · high"…). */
  pricingByOption?: Record<string, number>;
  /** The base price was seen on a real bill (or is a known real price). */
  priceConfirmed?: boolean;
  resolutions?: string[];
  /** kchar: per 1,000 characters of text (text to speech). */
  pricing: { unit: PricingUnit; usd: number };
  tier: ModelTier;
  /** Atlas endpoint used to submit the generation. */
  endpoint: GenerationEndpoint;
  mapInputs: (generic: GenericInputs) => Record<string, unknown>;
  camera?: CameraCapabilities;
  /** Only available when NIKKA_MOCK_ATLAS=1. */
  mock?: boolean;
}
