"use client";

import { ModelPicker } from "@/components/canvas/model-picker";
import { formatUsd } from "@/lib/cost/estimate";
import { estimateProduction, type ProductionSettings } from "@/lib/cost/production";
import { choicesOf, definitionLabel } from "@/lib/models/options";
import { api } from "@/lib/store/api";
import { defaultModels, useModels } from "@/lib/store/models";
import { cn } from "@/lib/utils";

type Settings = ProductionSettings & { defaultModels: Record<string, string> };

const FORMATS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];

/**
 * The storyboard's production choices — keyframe model, video model, format,
 * definitions — and what the whole storyboard would cost with them (one
 * keyframe and one animation per shot). Shown in the brief before validating,
 * and in the storyboard.
 */
export function ProductionPanel({
  projectId,
  settings,
  shots,
  onSaved,
  className,
}: {
  projectId: string;
  settings: Settings;
  shots: { durationSec: number }[];
  onSaved: () => Promise<unknown> | void;
  className?: string;
}) {
  const data = useModels();
  const { keyframe, video } = defaultModels(data?.models, settings);
  const kfModel = data?.models.find((m) => m.id === keyframe);
  const videoModel = data?.models.find((m) => m.id === video);
  const est = estimateProduction({ keyframe: kfModel, video: videoModel }, shots, settings);
  const kfDefs = choicesOf(kfModel?.options).definitions;
  const videoDefs = choicesOf(videoModel?.options).definitions;

  const save = async (patch: Partial<Record<keyof Settings, unknown>>) => {
    await api(`/api/projects/${projectId}`, { method: "PATCH", body: { settings: patch } });
    await onSaved();
  };
  const setModel = (role: "keyframe" | "video", id: string) => void save({ defaultModels: { ...settings.defaultModels, [role]: id } });

  const select = (label: string, value: string | undefined, values: string[], onChange: (v: string | null) => void, show = (v: string) => v) => (
    <label className="flex items-center gap-1.5">
      <span className="text-muted-foreground">{label}</span>
      <select
        value={value && values.includes(value) ? value : ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="h-7 rounded-md bg-surface px-1 font-mono text-[11px] outline-none"
        aria-label={label}
      >
        <option value="">défaut</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {show(v)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px]", className)}>
      <div className="flex items-center gap-1.5">
        <span className="text-muted-foreground">Image clé</span>
        <ModelPicker align="start" kinds={["t2i", "i2i"]} value={keyframe ?? undefined} onChange={(id) => setModel("keyframe", id)} />
      </div>
      {kfDefs.length > 1 && select("Déf.", settings.keyframeDefinition, kfDefs, (v) => void save({ keyframeDefinition: v }), definitionLabel)}
      <div className="flex items-center gap-1.5">
        <span className="text-muted-foreground">Vidéo</span>
        <ModelPicker align="start" kinds={["i2v"]} value={video ?? undefined} onChange={(id) => setModel("video", id)} />
      </div>
      {videoDefs.length > 1 && select("Déf.", settings.videoDefinition, videoDefs, (v) => void save({ videoDefinition: v }), definitionLabel)}
      {select("Format", settings.aspectRatio, FORMATS, (v) => void save({ aspectRatio: v }))}
      <div
        className="ml-auto flex items-baseline gap-2 font-mono whitespace-nowrap"
        title={`${est.shots} images clés (${formatUsd(est.keyframesUsd)}) + ${est.seconds} s de vidéo (${formatUsd(est.videosUsd)}).${est.unconfirmed ? " ≈ : prix jamais vu sur une facture pour ce réglage, le réel peut être plus élevé." : ""}`}
      >
        <span className="text-muted-foreground">
          {est.shots} plans · {est.seconds} s
        </span>
        <span className={cn(est.unconfirmed && "text-origin-proposed")}>
          {est.unconfirmed ? "≈ " : ""}
          {formatUsd(est.totalUsd)}
        </span>
        <span className="text-[10px] text-muted-foreground">
          images {formatUsd(est.keyframesUsd)} + vidéo {formatUsd(est.videosUsd)}
        </span>
      </div>
    </div>
  );
}
