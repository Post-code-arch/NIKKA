import { optionKey, type ModelOptions } from "@/lib/models/options";
import { estimateCostUsd, priceUnconfirmed, round, type PricingLike } from "./estimate";

/**
 * Production settings of a project's storyboard (format, image and video
 * definition) and the estimate of a whole storyboard. Client-safe: the brief
 * and the storyboard show the same numbers the server confirms.
 */

export interface ProductionSettings {
  aspectRatio?: string;
  keyframeDefinition?: string;
  videoDefinition?: string;
}

type Stage = "sketch" | "keyframe" | "video";
type ModelLike = PricingLike & { options?: ModelOptions; kind: string };

/** What a stage asks the model for (only what the model offers is sent). */
export function stagePick(settings: ProductionSettings | undefined, stage: Stage) {
  return {
    aspectRatio: settings?.aspectRatio,
    resolution: stage === "video" ? settings?.videoDefinition : stage === "keyframe" ? settings?.keyframeDefinition : undefined,
  };
}

export function stageOption(model: { options?: ModelOptions }, settings: ProductionSettings | undefined, stage: Stage) {
  return optionKey(model.options, stagePick(settings, stage));
}

export interface ProductionEstimate {
  shots: number;
  seconds: number;
  keyframesUsd: number;
  videosUsd: number;
  totalUsd: number;
  /** A price never seen on a bill for this setting: the real one may be higher. */
  unconfirmed: boolean;
}

/** One keyframe and one animation per shot, with the chosen models and settings. */
export function estimateProduction(
  models: { keyframe?: ModelLike; video?: ModelLike },
  shots: { durationSec: number }[],
  settings: ProductionSettings | undefined,
): ProductionEstimate {
  const kfOption = models.keyframe ? stageOption(models.keyframe, settings, "keyframe") : undefined;
  const vOption = models.video ? stageOption(models.video, settings, "video") : undefined;
  const keyframesUsd = models.keyframe ? round(shots.length * estimateCostUsd(models.keyframe, { option: kfOption })) : 0;
  const videosUsd = models.video ? round(shots.reduce((n, s) => n + estimateCostUsd(models.video!, { seconds: s.durationSec, option: vOption }), 0)) : 0;
  return {
    shots: shots.length,
    seconds: shots.reduce((n, s) => n + s.durationSec, 0),
    keyframesUsd,
    videosUsd,
    totalUsd: round(keyframesUsd + videosUsd),
    unconfirmed:
      (!!models.keyframe && priceUnconfirmed(models.keyframe, kfOption)) || (!!models.video && priceUnconfirmed(models.video, vOption)),
  };
}
