"use client";

import { createContext, useContext, useState } from "react";
import type { NodeProps } from "@xyflow/react";
import { AlertTriangle, ArrowRightToLine, Check, Film, ImagePlus, Layers, Loader2, Lock, LockOpen, Minus, Plus, Sparkles, SquareStack, Wand2, X } from "@/components/icons";
import { AudioPlayer } from "@/components/media/audio-player";
import { NodeCard, NodeChip, NodeField, NodePanel, NodeValue } from "@/components/nodes/node-card";
import { Port } from "@/components/nodes/port";
import { Thumb } from "@/components/bible/view-thumb";
import { IconPill, Pill } from "@/components/ui/pill";
import type { NodeRun } from "@/db/schema";
import { estimateCostUsd, followsSourceLength, formatUsd, priceUnconfirmed } from "@/lib/cost/estimate";
import { NODE_ORDER, NODE_SPECS, PORT_COLOR, PORT_LABEL, VOICE_MAX_CHARS, VOICE_SAFE_CHARS, type GraphNodeData, type NodeType } from "@/lib/graph/types";
import type { ModelInfo } from "@/lib/models/registry";
import type { ProjectTree } from "@/lib/projects/queries";
import { assetUrl } from "@/lib/store/api";
import { choicesOf, definitionLabel, optionKey, resolveChoice } from "@/lib/models/options";
import { cn } from "@/lib/utils";

const QUALITY_LABEL: Record<string, string> = { low: "basse", medium: "moyenne", high: "haute", xhigh: "très haute", max: "max" };
import { ModelPicker } from "./model-picker";
import { NODE_SHORTCUTS } from "./shortcuts";
import { VoicePicker } from "./voice-picker";

/** What every node of the project canvas can read and do. */
export interface GraphContextValue {
  project: ProjectTree;
  models: ModelInfo[];
  runs: NodeRun[];
  updateData: (nodeId: string, patch: Partial<GraphNodeData>) => void;
  run: (nodeId: string, variants: number) => void;
  sendToShot: (runId: string, shotId: string) => void;
  upload: (nodeId: string, file: File) => void;
  /** Prompt enhancer: runs the LLM on the node's input. */
  enhance: (nodeId: string) => Promise<void>;
  /** Text currently arriving on a node's prompt input. */
  inputText: (nodeId: string) => string;
  /** Is something wired on this input? */
  wired: (nodeId: string, handle: string) => boolean;
  sourceSeconds: (nodeId: string) => number | undefined;
  llm: { mock: boolean; estimatedUsdPerCall: number };
  /** Composition: opens the layer editor; flattens the saved composition into a new result. */
  openCompose: (nodeId: string) => void;
  renderCompose: (nodeId: string) => Promise<void>;
}

/** Checkerboard behind transparent images. */
export const CHECKER: React.CSSProperties = {
  background: "repeating-conic-gradient(#3a3a3a 0% 25%, #262626 0% 50%) 50% / 12px 12px",
};

export const GraphContext = createContext<GraphContextValue | null>(null);
function useGraph() {
  const ctx = useContext(GraphContext);
  if (!ctx) throw new Error("GraphContext missing");
  return ctx;
}

type Props = NodeProps & { data: GraphNodeData; type: NodeType };

function Ports({ type }: { type: NodeType }) {
  const { inputs, outputs } = NODE_SPECS[type];
  return (
    <div className="mb-2 flex items-start justify-between">
      <div>
        {inputs.map((p) => (
          <Port key={p.id} id={p.id} kind="target" color={PORT_COLOR[p.type]} label={p.label ?? PORT_LABEL[p.type]} />
        ))}
      </div>
      <div>
        {outputs.map((p) => (
          <Port key={p.id} id={p.id} kind="source" color={PORT_COLOR[p.type]} label={p.label ?? PORT_LABEL[p.type]} />
        ))}
      </div>
    </div>
  );
}

function Media({ assetId, kind, className }: { assetId: string; kind: "image" | "video" | "audio"; className?: string }) {
  if (kind === "audio") return <AudioPlayer src={assetUrl(assetId)} className="w-full py-1" />;
  return kind === "video" ? (
    <video
      src={`${assetUrl(assetId)}#t=0.1`}
      preload="metadata"
      muted
      loop
      playsInline
      className={cn("object-cover", className)}
      onMouseEnter={(e) => void e.currentTarget.play()}
      onMouseLeave={(e) => e.currentTarget.pause()}
    />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={assetUrl(assetId)} alt="" className={cn("object-cover", className)} />
  );
}

// --- Inputs ---------------------------------------------------------------------------

export function TextNode({ data, id, selected }: Props) {
  const { updateData } = useGraph();
  const [text, setText] = useState(data.text ?? "");
  return (
    <NodeCard title="Texte" width={260} glow={selected ? PORT_COLOR.text : undefined}>
      <NodePanel className="space-y-2">
        <Ports type="text" />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== (data.text ?? "") && updateData(id, { text })}
          rows={5}
          placeholder="Écris ton prompt…"
          className="nodrag nowheel w-full resize-none rounded-md bg-surface p-2 text-[11px] leading-relaxed outline-none placeholder:text-muted-foreground/60"
        />
      </NodePanel>
    </NodeCard>
  );
}

function ImportNode({ data, id, type, selected }: Props) {
  const { upload } = useGraph();
  const video = type === "video";
  const [error, setError] = useState<string | null>(null);
  return (
    <NodeCard title={video ? "Vidéo" : "Image"} width={230} glow={selected ? PORT_COLOR[video ? "video" : "image"] : undefined}>
      <NodePanel className="space-y-2">
        <Ports type={type} />
        <label className="nodrag block cursor-pointer">
          {data.assetId ? (
            <Media assetId={data.assetId} kind={video ? "video" : "image"} className="aspect-video w-full rounded-md" />
          ) : (
            <div className="grid aspect-video w-full place-items-center rounded-md border border-dashed text-[11px] text-muted-foreground">
              <span className="flex flex-col items-center gap-1">
                {video ? <Film className="size-4" /> : <ImagePlus className="size-4" />}
                {video ? "Choisir une vidéo" : "Choisir une image"}
              </span>
            </div>
          )}
          <input
            type="file"
            accept={video ? "video/*" : "image/*"}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (!f.type.startsWith(video ? "video/" : "image/")) {
                setError(video ? "Ce fichier n'est pas une vidéo" : "Ce fichier n'est pas une image");
                return;
              }
              setError(null);
              upload(id, f);
            }}
          />
        </label>
        {error && <div className="text-[10px] text-destructive">{error}</div>}
        {data.assetId && !error && <div className="text-[10px] text-muted-foreground">Clic sur le média pour le remplacer</div>}
      </NodePanel>
    </NodeCard>
  );
}

export const ImageNode = (p: Props) => <ImportNode {...p} type="image" />;

/** A bible reference: its images (all views) and its descriptor, injected word for word. */
export function ReferenceNode({ data, id, selected }: Props) {
  const { project, updateData } = useGraph();
  const ref = project.references.find((r) => r.id === data.referenceId);
  const views = ref?.variants[0]?.views ?? [];
  return (
    <NodeCard title="Référence" width={250} glow={selected ? PORT_COLOR.image : undefined}>
      <NodePanel className="space-y-2">
        <Ports type="reference" />
        <select
          value={data.referenceId ?? ""}
          onChange={(e) => updateData(id, { referenceId: e.target.value || undefined })}
          className="nodrag h-7 w-full rounded-md bg-surface px-1.5 text-[11px] outline-none"
        >
          <option value="">{project.references.length ? "Choisir dans la bible…" : "Bible vide (onglet Storyboard → Bible)"}</option>
          {project.references.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        {ref && (
          <>
            {views.length > 0 ? (
              <div className="grid grid-cols-4 gap-1">
                {views.slice(0, 8).map((v, i) => (
                  <Thumb key={`${v.assetId}-${i}`} assetId={v.assetId} className="aspect-square w-full" />
                ))}
              </div>
            ) : (
              <p className="text-[10px] text-muted-foreground">Aucune image : ajoute des vues dans sa fiche (Bible).</p>
            )}
            <p className="nowheel max-h-20 overflow-y-auto text-[10px] leading-relaxed text-muted-foreground">{ref.descriptor || "Pas de descripteur."}</p>
            <div className="text-[10px] text-muted-foreground">
              {views.length} image{views.length > 1 ? "s" : ""} → « références » · descripteur → « prompt »
            </div>
          </>
        )}
      </NodePanel>
    </NodeCard>
  );
}

/** What the model must avoid; only sent to models that accept a negative prompt. */
export function NegativeNode({ data, id, selected }: Props) {
  const { updateData } = useGraph();
  const [text, setText] = useState(data.text ?? "");
  return (
    <NodeCard title="Négatif" width={240} glow={selected ? PORT_COLOR.negative : undefined}>
      <NodePanel className="space-y-2">
        <Ports type="negative" />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== (data.text ?? "") && updateData(id, { text })}
          rows={3}
          placeholder="flou, texte, filigrane, mains déformées…"
          className="nodrag nowheel w-full resize-none rounded-md bg-surface p-2 text-[11px] leading-relaxed outline-none placeholder:text-muted-foreground/50"
        />
        <div className="text-[10px] text-muted-foreground">Envoyé seulement aux modèles marqués « négatif ».</div>
      </NodePanel>
    </NodeCard>
  );
}
export const VideoNode = (p: Props) => <ImportNode {...p} type="video" />;

// --- Prompt enhancer (LLM) -------------------------------------------------------------

export function PromptEnhancerNode({ data, id, selected }: Props) {
  const { updateData, enhance, inputText, llm } = useGraph();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState(data.text ?? "");
  const [base, setBase] = useState(data.text ?? "");
  if (base !== (data.text ?? "")) {
    setBase(data.text ?? "");
    setDraft(data.text ?? "");
  }
  const input = inputText(id);
  const stale = !!data.text && data.source !== undefined && data.source !== input;
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await enhance(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <NodeCard
      title="Prompt enhancer"
      width={300}
      glow={busy ? PORT_COLOR.text : selected ? "var(--ring)" : undefined}
      action={
        <NodeChip className="nodrag" onClick={() => void run()} disabled={busy || !input}>
          {busy ? <Loader2 className="animate-spin" /> : <Wand2 />} {data.text ? "Relancer" : "Améliorer"}
        </NodeChip>
      }
    >
      <NodePanel className="space-y-2">
        <Ports type="promptEnhancer" />
        <NodeField label="LLM">
          <ModelPicker kinds={["llm"]} value={data.modelId} onChange={(modelId) => updateData(id, { modelId })} />
        </NodeField>
        <NodeField label="Pour">
          <select
            value={data.target ?? "image"}
            onChange={(e) => updateData(id, { target: e.target.value as "image" | "video" })}
            className="nodrag h-7 rounded-md bg-surface px-1.5 text-[11px] outline-none"
          >
            <option value="image">une image</option>
            <option value="video">une vidéo</option>
          </select>
        </NodeField>
        <input
          defaultValue={data.instruction ?? ""}
          key={data.instruction ?? ""}
          onBlur={(e) => e.target.value !== (data.instruction ?? "") && updateData(id, { instruction: e.target.value || undefined })}
          placeholder="Consigne (optionnel) : plus sombre, style anime…"
          className="nodrag h-7 w-full rounded-md bg-surface px-2 text-[11px] outline-none placeholder:text-muted-foreground/50"
        />
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => draft !== (data.text ?? "") && updateData(id, { text: draft })}
          rows={6}
          placeholder={input ? "Clique sur « Améliorer » : le prompt enrichi apparaît ici, modifiable." : "Branche un node Texte sur l'entrée prompt."}
          className="nodrag nowheel w-full resize-none rounded-md bg-surface p-2 text-[11px] leading-relaxed outline-none placeholder:text-muted-foreground/50"
        />
        {stale && (
          <p className="text-[10px] text-origin-proposed">
            <AlertTriangle className="mr-1 inline size-3" />
            Le texte d&apos;entrée a changé : relance pour le prendre en compte.
          </p>
        )}
        {error && <p className="text-[10px] text-destructive">{error}</p>}
        <div className="text-[10px] text-muted-foreground">
          LLM · {llm.mock ? "gratuit (mock)" : `≈ ${formatUsd(llm.estimatedUsdPerCall)} par appel`}
        </div>
      </NodePanel>
    </NodeCard>
  );
}

// --- Generators ------------------------------------------------------------------------

function runSummary(runs: NodeRun[]) {
  return {
    running: runs.filter((t) => t.status === "queued" || t.status === "processing").length,
    failed: runs.filter((t) => t.status === "failed").length,
    done: runs.filter((t) => t.status === "completed").length,
  };
}

/** Optional link to the storyboard: pick a shot, the result becomes one of its takes. */
function SendToShot({ run }: { run: NodeRun }) {
  const { project, sendToShot } = useGraph();
  const [open, setOpen] = useState(false);
  const shots = project.sequences.flatMap((s, i) =>
    s.shots.map((sh, j) => ({ id: sh.id, number: `${i + 1}.${j + 1}`, label: sh.description.value })),
  );
  const sentTo = run.sentTakeId ? shots.find((s) => s.id === run.shotId) : undefined;
  return (
    <div className="nodrag relative mt-1.5">
      <Pill
        className="h-7 w-full justify-center text-[11px]"
        onClick={() => setOpen((o) => !o)}
        title="Optionnel : ajoute ce résultat aux prises d'un plan du storyboard"
      >
        {sentTo ? (
          <>
            <Check /> Envoyé au plan {sentTo.number}
          </>
        ) : (
          <>
            <ArrowRightToLine /> Envoyer au plan…
          </>
        )}
      </Pill>
      {open && (
        <div className="island nowheel absolute top-8 right-0 left-0 z-30 max-h-56 overflow-y-auto p-1">
          <div className="flex items-center justify-between px-1.5 py-1 text-[10px] text-muted-foreground">
            Choisis un plan
            <IconPill aria-label="Fermer" className="size-5 bg-transparent" onClick={() => setOpen(false)}>
              <X />
            </IconPill>
          </div>
          {shots.length === 0 && <p className="px-2 py-1 text-[10px] text-muted-foreground">Aucun plan : crée-en dans le storyboard.</p>}
          {shots.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setOpen(false);
                sendToShot(run.id, s.id);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-surface-2"
            >
              <span className="shrink-0 font-mono">{s.number}</span>
              <span className="truncate text-muted-foreground">{s.label || "Sans action"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function GeneratorNode({ data, id, type, selected }: Props) {
  const { models, runs, updateData, run, wired, sourceSeconds } = useGraph();
  const spec = NODE_SPECS[type];
  const kind = spec.model!;
  const kinds = [kind, ...(spec.altModels ?? [])];
  const video = kind === "t2v" || kind === "i2v" || kind === "v2v" || kind === "r2v";
  const hasRefs = wired(id, "refs");
  const choices = models.filter((m) => kinds.includes(m.kind as typeof kind));
  // Same default as the server: an edit model when references are wired.
  const model =
    choices.find((m) => m.id === data.modelId) ??
    (hasRefs ? choices.find((m) => !!m.maxReferenceImages) : undefined) ??
    choices.find((m) => m.kind === kind);
  const issues = [
    hasRefs && model && !model.maxReferenceImages && "ce modèle n'accepte pas d'images de référence",
    !hasRefs && model?.kind === "i2i" && "ce modèle d'édition a besoin d'images sur « références »",
    wired(id, "negative") && model && !model.supportsNegativePrompt && "ce modèle n'accepte pas de prompt négatif",
    wired(id, "end") && model && !model.supportsStartEndFrames && "ce modèle n'accepte pas d'image de fin",
    type === "videoToVideo" && model?.kind === "r2v" && !model.maxReferenceVideos && "ce modèle n'accepte pas de vidéo en référence",
    wired(id, "videos") && model && !model.maxReferenceVideos && "ce modèle n'accepte pas de vidéos de référence",
  ].filter((x): x is string => !!x);
  const durations = model?.durations ?? [];
  // A video edit without a duration input keeps the source's length.
  const fromSource = type === "videoToVideo" && !!model && followsSourceLength(model);
  const srcSec = fromSource ? sourceSeconds(id) : undefined;
  const duration = fromSource && srcSec ? Math.ceil(srcSec) : (data.durationSec ?? durations[0] ?? 5);
  const [variants, setVariants] = useState(1);
  const pick = { aspectRatio: data.aspectRatio, resolution: data.resolution, quality: data.quality };
  const opts = choicesOf(model?.options);
  const chosen = resolveChoice(model?.options, pick);
  const option = optionKey(model?.options, pick);
  // A decomposition is billed per image returned: estimated on the most it may return.
  const images = type === "decompose" ? (data.layerCount ?? 8) : 1;
  const unit = model ? images * estimateCostUsd(model, { seconds: video ? duration : 5, option }) : 0;
  const unconfirmed = model ? priceUnconfirmed(model, option) : false;
  const mine = runs.filter((r) => r.nodeId === id);
  const status = runSummary(mine);
  const done = mine.filter((r) => r.status === "completed" && r.assetId);
  const shown = done.find((r) => r.id === data.selectedRunId) ?? done[0];
  const color = video ? "var(--port-video)" : "var(--port-image)";
  const transparent = type === "removeBackground" || type === "decompose";
  const layers = type === "decompose" ? (shown?.meta?.layers ?? []) : [];
  const layerIndex = data.layerIndex ?? (layers.length > 1 ? 1 : 0);
  return (
    <NodeCard
      title={NODE_SPECS[type].label}
      width={280}
      glow={status.running ? color : selected ? "var(--ring)" : undefined}
      action={
        <NodeChip className="nodrag" onClick={() => run(id, variants)} disabled={!model}>
          <Sparkles /> {variants > 1 ? `Générer ×${variants}` : "Générer"}
        </NodeChip>
      }
    >
      <NodePanel>
        <Ports type={type} />
        <NodeField label="Modèle">
          <ModelPicker kinds={kinds} value={model?.id} onChange={(modelId) => updateData(id, { modelId })} />
        </NodeField>
        {issues.map((t) => (
          <p key={t} className="mb-1 text-[10px] text-origin-proposed">
            <AlertTriangle className="mr-1 inline size-3" />
            {t} : choisis-en un autre dans la liste (badges « réf », « négatif », « début + fin »).
          </p>
        ))}
        {opts.formats.length > 1 && !(fromSource && model?.autoDuration) && (
          <NodeField label="Format">
            <select
              value={chosen.aspectRatio}
              onChange={(e) => updateData(id, { aspectRatio: e.target.value })}
              className="nodrag h-7 rounded-md bg-surface px-1.5 font-mono text-[11px] outline-none"
            >
              {opts.formats.map((f) => (
                <option key={f} value={f}>
                  {f === "adaptive" ? "auto" : f}
                </option>
              ))}
            </select>
          </NodeField>
        )}
        {opts.definitions.length > 1 && (
          <NodeField label="Définition">
            <select
              value={chosen.resolution}
              onChange={(e) => updateData(id, { resolution: e.target.value })}
              className="nodrag h-7 max-w-36 rounded-md bg-surface px-1.5 text-[11px] outline-none"
            >
              {opts.definitions.map((d) => (
                <option key={d} value={d}>
                  {definitionLabel(d)}
                </option>
              ))}
            </select>
          </NodeField>
        )}
        {opts.qualities.length > 1 && (
          <NodeField label="Qualité">
            <select
              value={chosen.quality}
              onChange={(e) => updateData(id, { quality: e.target.value })}
              className="nodrag h-7 rounded-md bg-surface px-1.5 text-[11px] outline-none"
            >
              {opts.qualities.map((q) => (
                <option key={q} value={q}>
                  {QUALITY_LABEL[q] ?? q}
                </option>
              ))}
            </select>
          </NodeField>
        )}
        {fromSource && (
          <NodeField label="Durée">
            <span className="font-mono text-[11px] text-muted-foreground" title="Ce modèle garde la durée de la vidéo source">
              {srcSec ? `${Math.ceil(srcSec)}s · = source` : "= source"}
            </span>
          </NodeField>
        )}
        {video && durations.length > 0 && !fromSource && (
          <NodeField label="Durée">
            <select
              value={duration}
              onChange={(e) => updateData(id, { durationSec: Number(e.target.value) })}
              className="nodrag h-7 rounded-md bg-surface px-1.5 font-mono text-[11px] outline-none"
            >
              {durations.map((d) => (
                <option key={d} value={d}>
                  {d}s
                </option>
              ))}
            </select>
          </NodeField>
        )}
        {type === "decompose" && (
          <NodeField label="Calques max">
            <select
              value={data.layerCount ?? 8}
              onChange={(e) => updateData(id, { layerCount: Number(e.target.value) })}
              className="nodrag h-7 rounded-md bg-surface px-1.5 font-mono text-[11px] outline-none"
              title="Nombre maximum d'images rendues (le fond + les calques). Plus il est grand, plus le découpage est fin."
            >
              {[4, 6, 8, 12, 16, 24, 30].filter((n) => n <= (model?.maxLayers ?? 30)).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </NodeField>
        )}
        {model?.supportsSeed && (
          <NodeField label="Seed">
            <div className="nodrag flex items-center gap-1">
              <input
                type="number"
                value={data.seed ?? ""}
                placeholder="aléatoire"
                onChange={(e) => updateData(id, { seed: e.target.value === "" ? undefined : Math.trunc(Number(e.target.value)) })}
                className="h-7 w-24 rounded-md bg-surface px-1.5 font-mono text-[11px] outline-none placeholder:text-muted-foreground/50"
              />
              <IconPill
                aria-label={data.seedLocked ? "Déverrouiller le seed" : "Verrouiller le seed"}
                title={data.seedLocked ? "Seed verrouillé : les variantes partent de ce seed (+1, +2…)" : "Seed aléatoire à chaque génération"}
                className={cn("size-7", data.seedLocked && "bg-foreground text-background hover:bg-foreground hover:text-background")}
                onClick={() => updateData(id, { seedLocked: !data.seedLocked })}
              >
                {data.seedLocked ? <Lock /> : <LockOpen />}
              </IconPill>
            </div>
          </NodeField>
        )}
        <NodeField label="Variantes">
          <div className="nodrag flex items-center gap-1">
            <NodeValue className="min-w-0 cursor-pointer px-1.5" onClick={() => setVariants((v) => Math.max(1, v - 1))}>
              <Minus />
            </NodeValue>
            <NodeValue mono className="min-w-9 justify-center">
              {variants}
            </NodeValue>
            <NodeValue className="min-w-0 cursor-pointer px-1.5" onClick={() => setVariants((v) => Math.min(8, v + 1))}>
              <Plus />
            </NodeValue>
          </div>
        </NodeField>
        <NodeField label="Coût estimé">
          <NodeValue
            mono
            className={cn("justify-end", unconfirmed && "text-origin-proposed")}
            title={unconfirmed ? "Prix de base du catalogue, jamais vu sur une facture pour ce réglage : le réel peut être plus élevé (souvent ×1,5 à ×2). NIKKA l'apprend au premier appel." : "Prix déjà constaté sur une facture Atlas"}
          >
            {unconfirmed ? "≈ " : ""}
            {formatUsd(unit * variants)}
          </NodeValue>
        </NodeField>
        <div className="mt-1 text-[10px] text-muted-foreground">
          {mine.length === 0 ? "Aucun résultat" : `${status.done} résultat${status.done > 1 ? "s" : ""}`}
          {status.running > 0 && <span className="text-port-image"> · {status.running} en cours</span>}
          {status.failed > 0 && (
            <span className="text-destructive" title={mine.find((r) => r.status === "failed")?.error ?? ""}>
              {" "}
              · {status.failed} échec
            </span>
          )}
        </div>
      </NodePanel>
      {mine.length > 0 && (
        <div className="mt-1.5 rounded-[10px] bg-surface-2 p-1.5">
          {shown?.assetId ? (
            <div className="rounded-md" style={transparent ? CHECKER : undefined}>
              <Media assetId={shown.assetId} kind={shown.kind} className={cn("aspect-video w-full rounded-md", transparent && "object-contain")} />
            </div>
          ) : (
            <Thumb status={mine[0].status} className="aspect-video w-full" />
          )}
          {layers.length > 0 && (
            <div className="mt-1.5">
              <div className="mb-1 text-[10px] text-muted-foreground">
                {layers.length - 1} calque{layers.length > 2 ? "s" : ""} · sortie « calque choisi » :{" "}
                <span className="text-foreground">{layers[layerIndex]?.name ?? (layerIndex === 0 ? "fond" : `calque ${layerIndex}`)}</span>
              </div>
              <div className="nodrag nowheel flex gap-1 overflow-x-auto pb-0.5">
                {layers.map((l, i) => (
                  <button
                    key={l.assetId}
                    type="button"
                    title={`${l.name ?? (i === 0 ? "fond" : `calque ${i}`)}${l.description ? ` — ${l.description}` : ""}`}
                    onClick={() => updateData(id, { layerIndex: i })}
                    className={cn("shrink-0 rounded-md border-2", i === layerIndex ? "border-port-layers" : "border-transparent")}
                    style={CHECKER}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={assetUrl(l.assetId)} alt="" className="h-9 w-9 rounded object-contain" />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="nodrag nowheel mt-1.5 flex gap-1 overflow-x-auto pb-0.5">
            {mine.map((r, i) => (
              <button
                key={r.id}
                type="button"
                title={`Résultat ${mine.length - i}${r.seed ? ` · seed ${r.seed}` : ""}${r.error ? ` — ${r.error}` : ""}${r.sentTakeId ? " · envoyé au storyboard" : ""}`}
                onClick={() => r.status === "completed" && updateData(id, { selectedRunId: r.id })}
                className={cn("relative shrink-0 rounded-md border-2", shown?.id === r.id ? "border-foreground/80" : "border-transparent")}
              >
                <Thumb assetId={r.kind === "image" ? r.assetId : undefined} status={r.status} className="h-8 w-12" />
                {r.kind === "video" && r.status === "completed" && (
                  <span className="absolute inset-0 grid place-items-center text-[8px] text-white">▶</span>
                )}
                {r.sentTakeId && <Check className="absolute top-0.5 right-0.5 size-2.5 rounded-full bg-origin-validated p-px text-black" />}
              </button>
            ))}
          </div>
          {shown && <SendToShot run={shown} />}
        </div>
      )}
    </NodeCard>
  );
}

export const TextToImageNode = (p: Props) => <GeneratorNode {...p} type="textToImage" />;
export const TextToVideoNode = (p: Props) => <GeneratorNode {...p} type="textToVideo" />;
export const ImageToVideoNode = (p: Props) => <GeneratorNode {...p} type="imageToVideo" />;
export const VideoToVideoNode = (p: Props) => <GeneratorNode {...p} type="videoToVideo" />;
export const ReferenceToVideoNode = (p: Props) => <GeneratorNode {...p} type="referenceToVideo" />;
export const RemoveBackgroundNode = (p: Props) => <GeneratorNode {...p} type="removeBackground" />;
export const DecomposeNode = (p: Props) => <GeneratorNode {...p} type="decompose" />;

// --- Voice off --------------------------------------------------------------------------

/** How each family lets the text steer the delivery, as its Atlas page documents it. */
function deliveryHint(modelId?: string): string | null {
  if (!modelId) return null;
  if (/^elevenlabs\/v4/.test(modelId) || modelId === "mock/text-to-speech") {
    return "Jeu : écris [whispers], [cheerfully], [sighs] ou [laughs] dans le texte.";
  }
  if (/^minimax\/speech-2\.8/.test(modelId)) return "Jeu : (laughs), (sighs), (breath) dans le texte ; pause : <#0.5#>.";
  if (/^xai\/tts/.test(modelId)) return "Jeu : [pause] ou <whisper>texte</whisper> dans le texte.";
  if (/gemini.*tts/.test(modelId)) return "Jeu : donne le ton en tête, en anglais : « Say cheerfully: … ».";
  return null;
}

/** A voice reads a text: pick the model and the voice (free samples), generate, listen, download. */
export function VoiceOverNode({ data, id, selected }: Props) {
  const { models, runs, updateData, run, wired, inputText } = useGraph();
  const choices = models.filter((m) => m.kind === "tts");
  const model = choices.find((m) => m.id === data.modelId) ?? choices[0];
  const voices = model?.voices ?? [];
  const voiceId = data.voice ?? model?.defaultVoice;
  const voice = voices.find((v) => v.id === voiceId);
  const linked = wired(id, "prompt");
  const [draft, setDraft] = useState(data.text ?? "");
  const text = linked ? inputText(id) : draft.trim();
  const chars = text.length;
  const [variants, setVariants] = useState(1);
  const unit = model ? estimateCostUsd(model, { chars }) : 0;
  const unconfirmed = model ? priceUnconfirmed(model, undefined) : false;
  const mine = runs.filter((r) => r.nodeId === id);
  const status = runSummary(mine);
  const hint = deliveryHint(model?.id);
  const save = () => draft !== (data.text ?? "") && updateData(id, { text: draft });
  return (
    <NodeCard
      title="Voix off"
      width={300}
      glow={status.running ? PORT_COLOR.audio : selected ? "var(--ring)" : undefined}
      action={
        <NodeChip
          className="nodrag"
          // The text typed is saved first: the server reads it from the canvas.
          onMouseDown={save}
          onClick={() => run(id, variants)}
          disabled={!model || !chars || chars > VOICE_MAX_CHARS}
          title={!chars ? "Écris d'abord le texte" : chars > VOICE_MAX_CHARS ? `${VOICE_MAX_CHARS} caractères au plus` : undefined}
        >
          <Sparkles /> {variants > 1 ? `Générer ×${variants}` : "Générer"}
        </NodeChip>
      }
    >
      <NodePanel>
        <Ports type="voiceOver" />
        <NodeField label="Modèle">
          <ModelPicker kinds={["tts"]} value={model?.id} onChange={(modelId) => updateData(id, { modelId, voice: undefined })} />
        </NodeField>
        <NodeField label="Voix">
          {model && voices.length ? (
            <VoicePicker modelId={model.id} voices={voices} value={voice?.id} onChange={(v) => updateData(id, { voice: v })} />
          ) : (
            <span className="text-[11px] text-muted-foreground">{model ? "celle du modèle" : "—"}</span>
          )}
        </NodeField>
        {linked ? (
          <div className="mb-1">
            <div className="mb-1 text-[10px] text-muted-foreground">Texte branché sur « texte » :</div>
            <p className="nowheel max-h-28 overflow-y-auto rounded-md bg-surface p-2 text-[11px] leading-relaxed whitespace-pre-wrap">
              {text || <span className="text-muted-foreground/60">(vide)</span>}
            </p>
          </div>
        ) : (
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={save}
            rows={6}
            placeholder="Écris le texte que la voix va lire…"
            className="nodrag nowheel mb-1 w-full resize-none rounded-md bg-surface p-2 text-[11px] leading-relaxed outline-none placeholder:text-muted-foreground/60"
          />
        )}
        <div className="mb-1 flex items-baseline justify-between gap-2 text-[10px] text-muted-foreground">
          <span className="min-w-0">{hint}</span>
          <span className={cn("shrink-0 font-mono", chars > VOICE_MAX_CHARS ? "text-destructive" : chars > VOICE_SAFE_CHARS && "text-origin-proposed")}>
            {chars.toLocaleString("fr-FR")} car.
          </span>
        </div>
        {chars > VOICE_SAFE_CHARS && (
          <p className="mb-1 text-[10px] text-origin-proposed">
            <AlertTriangle className="mr-1 inline size-3" />
            {chars > VOICE_MAX_CHARS
              ? `Trop long : ${VOICE_MAX_CHARS.toLocaleString("fr-FR")} caractères au plus. Découpe le texte en plusieurs nodes.`
              : `Au-delà de ${VOICE_SAFE_CHARS.toLocaleString("fr-FR")} caractères la génération peut couper : découpe plutôt en plusieurs nodes.`}
          </p>
        )}
        <NodeField label="Variantes">
          <div className="nodrag flex items-center gap-1">
            <NodeValue className="min-w-0 cursor-pointer px-1.5" onClick={() => setVariants((v) => Math.max(1, v - 1))}>
              <Minus />
            </NodeValue>
            <NodeValue mono className="min-w-9 justify-center">
              {variants}
            </NodeValue>
            <NodeValue className="min-w-0 cursor-pointer px-1.5" onClick={() => setVariants((v) => Math.min(8, v + 1))}>
              <Plus />
            </NodeValue>
          </div>
        </NodeField>
        <NodeField label="Coût estimé">
          <NodeValue
            mono
            className={cn("justify-end", unconfirmed && "text-origin-proposed")}
            title={
              unconfirmed
                ? "Prix du catalogue par 1 000 caractères, jamais vu sur une facture : NIKKA l'apprend au premier appel."
                : "Prix déjà constaté sur une facture Atlas"
            }
          >
            {unconfirmed ? "≈ " : ""}
            {formatUsd(unit * variants)}
          </NodeValue>
        </NodeField>
        <div className="mt-1 text-[10px] text-muted-foreground">
          {mine.length === 0 ? "Aucune prise" : `${status.done} prise${status.done > 1 ? "s" : ""}`}
          {status.running > 0 && <span className="text-port-audio"> · {status.running} en cours</span>}
          {status.failed > 0 && <span className="text-destructive"> · {status.failed} échec</span>}
        </div>
      </NodePanel>
      {mine.length > 0 && (
        <div className="nowheel mt-1.5 max-h-72 space-y-1 overflow-y-auto rounded-[10px] bg-surface-2 p-1.5">
          {mine.map((r, i) => {
            const n = mine.length - i;
            const spoke = voices.find((v) => v.id === r.meta?.voice);
            return (
              <div key={r.id} className="rounded-md bg-surface px-2 py-1" title={r.seed ? `seed ${r.seed}` : undefined}>
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>
                    Prise {n}
                    {spoke && ` · ${spoke.name}`}
                  </span>
                  {r.status === "failed" && <span className="text-destructive">échec</span>}
                </div>
                {r.status === "completed" && r.assetId ? (
                  <AudioPlayer src={assetUrl(r.assetId)} download={`voix-off-${spoke?.name ?? r.meta?.voice ?? "nikka"}-${n}`} />
                ) : r.status === "failed" ? (
                  <p className="py-1 text-[10px] text-destructive">{r.error ?? "La génération a échoué"}</p>
                ) : (
                  <p className="flex items-center gap-1.5 py-1.5 text-[10px] text-muted-foreground">
                    <Loader2 className="size-3 animate-spin" /> Génération en cours…
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </NodeCard>
  );
}

// --- Composition ------------------------------------------------------------------------

/** Stacks images as layers; the editor places them, "Rendre" flattens them (local, free). */
export function ComposeNode({ data, id, selected }: Props) {
  const { runs, updateData, wired, openCompose, renderCompose } = useGraph();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = runs.filter((r) => r.nodeId === id && r.status === "completed" && r.assetId);
  const shown = mine.find((r) => r.id === data.selectedRunId) ?? mine[0];
  const hasInput = wired(id, "layers") || wired(id, "images");
  const cfg = data.compose;
  const render = async () => {
    setBusy(true);
    setError(null);
    try {
      await renderCompose(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <NodeCard
      title="Composition"
      width={280}
      glow={selected ? "var(--port-layers)" : undefined}
      action={
        <NodeChip className="nodrag" onClick={() => void render()} disabled={!hasInput || busy} title="Aplatir les calques en une image (local, gratuit)">
          {busy ? <Loader2 className="animate-spin" /> : <SquareStack />} Rendre
        </NodeChip>
      }
    >
      <NodePanel>
        <Ports type="compose" />
        {!hasInput ? (
          <p className="text-[10px] text-muted-foreground">
            Branche des images sur « images » (la première sert de fond) et/ou la sortie « calques » d&apos;un node Décomposer.
          </p>
        ) : (
          <Pill className="nodrag h-8 w-full justify-center text-[11px]" onClick={() => openCompose(id)}>
            <Layers /> Éditer les calques
          </Pill>
        )}
        <div className="mt-1.5 text-[10px] text-muted-foreground">
          {cfg ? `${cfg.width} × ${cfg.height} px` : "Cadre : celui du fond"}
          {" · "}
          {mine.length ? `${mine.length} rendu${mine.length > 1 ? "s" : ""}` : "pas encore rendu"} · gratuit
        </div>
        {error && <p className="mt-1 text-[10px] text-destructive">{error}</p>}
      </NodePanel>
      {shown?.assetId && (
        <div className="mt-1.5 rounded-[10px] bg-surface-2 p-1.5">
          <div className="rounded-md" style={CHECKER}>
            <Media assetId={shown.assetId} kind="image" className="aspect-video w-full rounded-md object-contain" />
          </div>
          {mine.length > 1 && (
            <div className="nodrag nowheel mt-1.5 flex gap-1 overflow-x-auto pb-0.5">
              {mine.map((r, i) => (
                <button
                  key={r.id}
                  type="button"
                  title={`Rendu ${mine.length - i}`}
                  onClick={() => updateData(id, { selectedRunId: r.id })}
                  className={cn("shrink-0 rounded-md border-2", shown.id === r.id ? "border-foreground/80" : "border-transparent")}
                >
                  <Thumb assetId={r.assetId ?? undefined} status={r.status} className="h-8 w-12" />
                </button>
              ))}
            </div>
          )}
          <SendToShot run={shown} />
        </div>
      )}
    </NodeCard>
  );
}

export const graphNodeTypes = {
  text: TextNode,
  image: ImageNode,
  video: VideoNode,
  reference: ReferenceNode,
  negative: NegativeNode,
  promptEnhancer: PromptEnhancerNode,
  textToImage: TextToImageNode,
  textToVideo: TextToVideoNode,
  imageToVideo: ImageToVideoNode,
  videoToVideo: VideoToVideoNode,
  referenceToVideo: ReferenceToVideoNode,
  removeBackground: RemoveBackgroundNode,
  decompose: DecomposeNode,
  compose: ComposeNode,
  voiceOver: VoiceOverNode,
};

// --- Palette ---------------------------------------------------------------------------

export const GROUP: Record<NodeType, string> = {
  text: "Entrées",
  image: "Entrées",
  video: "Entrées",
  reference: "Entrées",
  negative: "Texte",
  promptEnhancer: "Texte",
  textToImage: "Génération",
  textToVideo: "Génération",
  imageToVideo: "Génération",
  videoToVideo: "Génération",
  referenceToVideo: "Génération",
  removeBackground: "Calques",
  decompose: "Calques",
  compose: "Calques",
  voiceOver: "Voix",
};

export function NodePalette({
  x,
  y,
  onPick,
  onClose,
  types = NODE_ORDER,
  title = "Ajouter un node",
  search = false,
}: {
  x: number;
  y: number;
  onPick: (type: NodeType) => void;
  onClose: () => void;
  /** Only these node types (e.g. those that can take a dragged link). */
  types?: NodeType[];
  title?: string;
  /** Opened from the keyboard: type to filter, arrows to move, Enter to add. */
  search?: boolean;
}) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const query = q.trim().toLowerCase();
  const shown = types.filter(
    (t) => !query || `${NODE_SPECS[t].label} ${NODE_SPECS[t].description}`.toLowerCase().includes(query) || NODE_SHORTCUTS[t].toLowerCase() === query,
  );
  const current = Math.min(active, Math.max(0, shown.length - 1));
  return (
    <div className="island animate-pop absolute z-30 w-64 p-1.5" style={{ left: x, top: y }} onMouseDown={(e) => e.stopPropagation()}>
      <div className="mb-1 flex items-center justify-between px-1.5 text-[11px] text-muted-foreground">
        {title}
        <IconPill aria-label="Fermer" className="size-6 bg-transparent" onClick={onClose}>
          <X />
        </IconPill>
      </div>
      {search && (
        <input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, shown.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && shown[current]) {
              e.preventDefault();
              onPick(shown[current]);
            } else if (e.key === "Escape") onClose();
          }}
          placeholder="Chercher… (Entrée pour ajouter)"
          aria-label="Chercher un node"
          className="mb-1 h-7 w-full rounded-md bg-surface px-2 text-[11px] outline-none placeholder:text-muted-foreground/50"
        />
      )}
      <div className="nowheel max-h-96 overflow-y-auto">
        {shown.length === 0 && (
          <p className="px-2 py-1 text-[10px] text-muted-foreground">{types.length ? "Aucun node ne correspond." : "Aucun node ne prend ce type de lien."}</p>
        )}
        {shown.map((type, i) => (
          <div key={type}>
            {!query && (i === 0 || GROUP[shown[i - 1]] !== GROUP[type]) && (
              <div className="mt-1 px-2 pt-1 text-[9px] tracking-wide text-muted-foreground/70 uppercase">{GROUP[type]}</div>
            )}
            <button
              type="button"
              onClick={() => onPick(type)}
              onMouseEnter={() => setActive(i)}
              className={cn("flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-2", search && i === current && "bg-surface-2")}
            >
              <span className="min-w-0 flex-1">
                <div className="text-xs">{NODE_SPECS[type].label}</div>
                <div className="text-[10px] text-muted-foreground">{NODE_SPECS[type].description}</div>
              </span>
              <kbd className="mt-0.5 shrink-0 rounded border px-1 font-mono text-[9px] text-muted-foreground">{NODE_SHORTCUTS[type]}</kbd>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
