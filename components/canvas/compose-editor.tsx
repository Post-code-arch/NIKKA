"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, FlipHorizontal2, Loader2, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { IconPill, Pill } from "@/components/ui/pill";
import type { ComposeLayer, ComposeView } from "@/lib/graph/compose";
import { BLEND_MODES, type BlendMode, type ComposeConfig, type LayerPlacement } from "@/lib/graph/types";
import { api, assetUrl } from "@/lib/store/api";
import { cn } from "@/lib/utils";
import { CHECKER } from "./graph-nodes";

/**
 * Layer editor of a Composition node. The stage shows the frame at screen
 * size (instant CSS preview); "Appliquer" saves the placements and has the
 * server flatten them into a new result (same output everywhere).
 */

const BLEND_LABEL: Record<BlendMode, string> = {
  normal: "Normal",
  multiply: "Produit",
  screen: "Écran",
  overlay: "Incrustation",
  darken: "Obscurcir",
  lighten: "Éclaircir",
  "soft-light": "Lumière tamisée",
  "hard-light": "Lumière crue",
  difference: "Différence",
};

const FRAMES: { label: string; w: number; h: number }[] = [
  { label: "9:16 · 1080 × 1920", w: 1080, h: 1920 },
  { label: "16:9 · 1920 × 1080", w: 1920, h: 1080 },
  { label: "1:1 · 1080 × 1080", w: 1080, h: 1080 },
  { label: "4:5 · 1080 × 1350", w: 1080, h: 1350 },
];

const BACKGROUNDS: { label: string; value: string }[] = [
  { label: "Transparent", value: "transparent" },
  { label: "Blanc", value: "#ffffff" },
  { label: "Noir", value: "#000000" },
];

type Corner = "nw" | "ne" | "sw" | "se";
type Drag =
  | { mode: "move"; key: string; sx: number; sy: number; start: LayerPlacement }
  | { mode: "resize"; key: string; corner: Corner; sx: number; sy: number; start: LayerPlacement; free: boolean };

export function ComposeEditor({
  projectId,
  nodeId,
  onClose,
  onApply,
}: {
  projectId: string;
  nodeId: string;
  onClose: () => void;
  onApply: (cfg: ComposeConfig) => Promise<void>;
}) {
  const [view, setView] = useState<ComposeView | null>(null);
  const [frame, setFrame] = useState({ w: 0, h: 0, original: { w: 0, h: 0 } });
  const [background, setBackground] = useState("transparent");
  /** Bottom → top. */
  const [layers, setLayers] = useState<ComposeLayer[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });
  const stageArea = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  useEffect(() => {
    void api<ComposeView>(`/api/projects/${projectId}/canvas/compose?nodeId=${encodeURIComponent(nodeId)}`)
      .then((v) => {
        setView(v);
        setFrame({ w: v.width, h: v.height, original: { w: v.width, h: v.height } });
        setBackground(v.background);
        setLayers(v.layers);
        setSelected(v.layers.at(-1)?.key ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, [projectId, nodeId]);

  // Stage scale: the frame fits the free area.
  useEffect(() => {
    const el = stageArea.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  const scale = frame.w && frame.h ? Math.min((box.w - 32) / frame.w, (box.h - 32) / frame.h) : 1;

  const patch = useCallback((key: string, p: Partial<LayerPlacement>) => {
    setLayers((ls) => ls.map((l) => (l.key === key ? { ...l, placement: { ...l.placement, ...p } } : l)));
  }, []);
  const sel = layers.find((l) => l.key === selected);

  /** A new frame keeps the layout: everything is scaled uniformly and centred. */
  const changeFrame = (w: number, h: number) => {
    const s = Math.min(w / frame.w, h / frame.h);
    const dx = (w - frame.w * s) / 2;
    const dy = (h - frame.h * s) / 2;
    setLayers((ls) => ls.map((l) => ({ ...l, placement: { ...l.placement, x: l.placement.x * s + dx, y: l.placement.y * s + dy, w: l.placement.w * s, h: l.placement.h * s } })));
    setFrame((f) => ({ ...f, w, h }));
  };

  const fit = (l: ComposeLayer, how: "cover" | "contain" | "natural" | "center") => {
    const { w: nw, h: nh } = l.natural;
    const p = l.placement;
    if (how === "center") return patch(l.key, { x: (frame.w - p.w) / 2, y: (frame.h - p.h) / 2 });
    const s = how === "cover" ? Math.max(frame.w / nw, frame.h / nh) : how === "contain" ? Math.min(frame.w / nw, frame.h / nh) : 1;
    patch(l.key, { w: nw * s, h: nh * s, x: (frame.w - nw * s) / 2, y: (frame.h - nh * s) / 2 });
  };

  const move = (key: string, dir: 1 | -1) =>
    setLayers((ls) => {
      const i = ls.findIndex((l) => l.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= ls.length) return ls;
      const next = [...ls];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  // Keyboard: arrows nudge (Shift: 10 px), Delete hides, Escape deselects.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea, select")) return;
      e.stopPropagation();
      if (!sel) return;
      const step = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d) {
        e.preventDefault();
        patch(sel.key, { x: sel.placement.x + d[0], y: sel.placement.y + d[1] });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        patch(sel.key, { hidden: !sel.placement.hidden });
      } else if (e.key === "Escape") {
        setSelected(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [sel, patch]);

  /** Starts moving or resizing; the stage keeps the pointer until release. */
  const startDrag = (e: React.PointerEvent, d: Drag) => {
    e.stopPropagation();
    setSelected(d.key);
    (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-stage-area]")?.setPointerCapture?.(e.pointerId);
    setDrag(d);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag;
    if (!d) return;
    const dx = (e.clientX - d.sx) / scale;
    const dy = (e.clientY - d.sy) / scale;
    const s = d.start;
    if (d.mode === "move") return patch(d.key, { x: s.x + dx, y: s.y + dy });
    const left = d.corner === "nw" || d.corner === "sw";
    const top = d.corner === "nw" || d.corner === "ne";
    let w = Math.max(8, s.w + (left ? -dx : dx));
    let h = Math.max(8, s.h + (top ? -dy : dy));
    // Proportional unless Shift is held.
    if (!e.shiftKey && !d.free) h = (w * s.h) / s.w;
    else if (!e.shiftKey) w = (h * s.w) / s.h;
    patch(d.key, { w, h, x: left ? s.x + s.w - w : s.x, y: top ? s.y + s.h - h : s.y });
  };

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      await onApply({
        width: Math.round(frame.w),
        height: Math.round(frame.h),
        background,
        order: layers.map((l) => l.key),
        layers: Object.fromEntries(layers.map((l) => [l.key, l.placement])),
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const frameValue = FRAMES.find((f) => f.w === frame.w && f.h === frame.h) ? `${frame.w}x${frame.h}` : "original";

  return (
    <div className="animate-fade fixed inset-0 z-[60] flex flex-col bg-background/95 backdrop-blur-sm" role="dialog" aria-label="Éditeur de calques">
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-2.5">
        <span className="text-sm">Composition</span>
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          Cadre
          <select
            value={frameValue}
            onChange={(e) => {
              if (e.target.value === "original") return changeFrame(frame.original.w, frame.original.h);
              const [w, h] = e.target.value.split("x").map(Number);
              changeFrame(w, h);
            }}
            className="h-7 rounded-md bg-surface px-1.5 font-mono text-[11px] text-foreground outline-none"
            aria-label="Cadre"
          >
            <option value="original">
              d&apos;origine · {frame.original.w} × {frame.original.h}
            </option>
            {FRAMES.map((f) => (
              <option key={f.label} value={`${f.w}x${f.h}`}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          Fond
          <select value={background} onChange={(e) => setBackground(e.target.value)} className="h-7 rounded-md bg-surface px-1.5 text-[11px] text-foreground outline-none" aria-label="Fond">
            {BACKGROUNDS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
        <span className="hidden text-[10px] text-muted-foreground lg:inline">
          Glisser : déplacer · coins : redimensionner (Maj : libre) · flèches : 1 px (Maj : 10) · Suppr : masquer
        </span>
        <div className="ml-auto flex items-center gap-2">
          {error && <span className="max-w-80 truncate text-[11px] text-destructive" title={error}>{error}</span>}
          <Pill onClick={onClose}>Annuler</Pill>
          <Button size="sm" disabled={busy || !view} onClick={() => void apply()}>
            {busy && <Loader2 className="animate-spin" />} Appliquer
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Stage */}
        <div
          ref={stageArea}
          className="relative grid min-w-0 flex-1 place-items-center overflow-hidden"
          onPointerMove={onPointerMove}
          onPointerUp={() => setDrag(null)}
          data-stage-area
          onPointerDown={(e) => e.target === e.currentTarget && setSelected(null)}
        >
          {!view ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          ) : (
            <div
              className="relative overflow-hidden shadow-2xl"
              style={{ width: frame.w * scale, height: frame.h * scale, ...(background === "transparent" ? CHECKER : { background }) }}
              onPointerDown={(e) => e.target === e.currentTarget && setSelected(null)}
              data-testid="compose-stage"
            >
              {layers.map((l) =>
                l.placement.hidden ? null : (
                  <div
                    key={l.key}
                    data-layer={l.key}
                    className={cn("absolute cursor-move touch-none select-none", selected === l.key && "outline outline-2 outline-port-layers")}
                    style={{
                      left: l.placement.x * scale,
                      top: l.placement.y * scale,
                      width: l.placement.w * scale,
                      height: l.placement.h * scale,
                      opacity: l.placement.opacity,
                      mixBlendMode: l.placement.blend as React.CSSProperties["mixBlendMode"],
                    }}
                    onPointerDown={(e) => startDrag(e, { mode: "move", key: l.key, sx: e.clientX, sy: e.clientY, start: l.placement })}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={assetUrl(l.assetId)}
                      alt={l.name}
                      draggable={false}
                      className="pointer-events-none size-full"
                      style={{ transform: l.placement.flipX ? "scaleX(-1)" : undefined }}
                    />
                  </div>
                ),
              )}
              {/* Handles of the selected layer, above every layer */}
              {sel && !sel.placement.hidden &&
                (["nw", "ne", "sw", "se"] as Corner[]).map((c) => (
                  <ResizeHandle key={c} corner={c} placement={sel.placement} scale={scale} onStart={(e) => startDrag(e, { mode: "resize", key: sel.key, corner: c, sx: e.clientX, sy: e.clientY, start: sel.placement, free: false })} />
                ))}
            </div>
          )}
        </div>

        {/* Layers panel: top of the stack first */}
        <aside className="flex w-80 shrink-0 flex-col border-l" aria-label="Calques">
          <div className="border-b px-3 py-2 text-[11px] text-muted-foreground">
            {layers.length} calque{layers.length > 1 ? "s" : ""} · le haut de la liste passe devant
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {[...layers].reverse().map((l) => {
              const i = layers.indexOf(l);
              const active = selected === l.key;
              return (
                <div key={l.key} className={cn("mb-1 rounded-md", active ? "bg-surface-2" : "hover:bg-surface")}>
                  <div className="flex items-center gap-2 p-1.5">
                    <button type="button" className="shrink-0 rounded" style={CHECKER} onClick={() => setSelected(l.key)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={assetUrl(l.assetId)} alt="" className="size-9 rounded object-contain" />
                    </button>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelected(l.key)}>
                      <div className={cn("truncate text-xs", l.placement.hidden && "text-muted-foreground line-through")}>{l.name}</div>
                      <div className="text-[10px] text-muted-foreground">{l.fromPile ? "calque décomposé" : "image"}</div>
                    </button>
                    <IconPill aria-label="Monter" className="size-6 bg-transparent" disabled={i === layers.length - 1} onClick={() => move(l.key, 1)}>
                      <ArrowUp />
                    </IconPill>
                    <IconPill aria-label="Descendre" className="size-6 bg-transparent" disabled={i === 0} onClick={() => move(l.key, -1)}>
                      <ArrowDown />
                    </IconPill>
                    <IconPill
                      aria-label={l.placement.hidden ? "Afficher" : "Masquer"}
                      className="size-6 bg-transparent"
                      onClick={() => patch(l.key, { hidden: !l.placement.hidden })}
                    >
                      {l.placement.hidden ? <EyeOff /> : <Eye />}
                    </IconPill>
                  </div>
                  {active && (
                    <div className="space-y-2 px-2 pb-2 text-[11px]">
                      <label className="flex items-center gap-2">
                        <span className="w-16 text-muted-foreground">Opacité</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(l.placement.opacity * 100)}
                          onChange={(e) => patch(l.key, { opacity: Number(e.target.value) / 100 })}
                          className="flex-1"
                          aria-label="Opacité"
                        />
                        <span className="w-9 text-right font-mono">{Math.round(l.placement.opacity * 100)}%</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <span className="w-16 text-muted-foreground">Fusion</span>
                        <select
                          value={l.placement.blend}
                          onChange={(e) => patch(l.key, { blend: e.target.value as BlendMode })}
                          className="h-7 flex-1 rounded-md bg-surface px-1.5 outline-none"
                          aria-label="Mode de fusion"
                        >
                          {BLEND_MODES.map((b) => (
                            <option key={b} value={b}>
                              {BLEND_LABEL[b]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="grid grid-cols-4 gap-1 font-mono">
                        {(["x", "y", "w", "h"] as const).map((k) => (
                          <label key={k} className="flex items-center gap-1 rounded-md bg-surface px-1.5">
                            <span className="text-muted-foreground">{k === "w" ? "L" : k === "h" ? "H" : k.toUpperCase()}</span>
                            <input
                              type="number"
                              value={Math.round(l.placement[k])}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isFinite(v)) return;
                                // Width and height stay proportional.
                                if (k === "w") patch(l.key, { w: Math.max(1, v), h: (Math.max(1, v) * l.placement.h) / l.placement.w });
                                else if (k === "h") patch(l.key, { h: Math.max(1, v), w: (Math.max(1, v) * l.placement.w) / l.placement.h });
                                else patch(l.key, { [k]: v });
                              }}
                              className="h-7 w-full min-w-0 bg-transparent outline-none"
                              aria-label={k}
                            />
                          </label>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Pill className="h-6 text-[10px]" onClick={() => fit(l, "cover")}>Remplir le cadre</Pill>
                        <Pill className="h-6 text-[10px]" onClick={() => fit(l, "contain")}>Ajuster</Pill>
                        <Pill className="h-6 text-[10px]" onClick={() => fit(l, "natural")}>Taille d&apos;origine</Pill>
                        <Pill className="h-6 text-[10px]" onClick={() => fit(l, "center")}>Centrer</Pill>
                        <Pill className="h-6 text-[10px]" active={l.placement.flipX} onClick={() => patch(l.key, { flipX: !l.placement.flipX })}>
                          <FlipHorizontal2 /> Miroir
                        </Pill>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {view && layers.length === 0 && (
              <p className="p-2 text-[11px] text-muted-foreground">Aucun calque : branche des images ou une pile sur le node.</p>
            )}
          </div>
          <div className="border-t p-2">
            <IconPill aria-label="Fermer" className="hidden" onClick={onClose}>
              <X />
            </IconPill>
            <p className="text-[10px] text-muted-foreground">
              « Appliquer » enregistre et rend l&apos;image (en local, gratuit). Chaque rendu est un nouveau résultat du node.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function ResizeHandle({ corner: c, placement: p, scale, onStart }: { corner: Corner; placement: LayerPlacement; scale: number; onStart: (e: React.PointerEvent) => void }) {
  return (
    <span
      data-handle={c}
      className="absolute z-10 size-3 -translate-x-1/2 -translate-y-1/2 touch-none rounded-sm border border-black/40 bg-white"
      style={{
        left: (p.x + (c === "ne" || c === "se" ? p.w : 0)) * scale,
        top: (p.y + (c === "sw" || c === "se" ? p.h : 0)) * scale,
        cursor: c === "nw" || c === "se" ? "nwse-resize" : "nesw-resize",
      }}
      onPointerDown={onStart}
    />
  );
}
