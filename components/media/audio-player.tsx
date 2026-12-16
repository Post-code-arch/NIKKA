"use client";

import { useRef, useState } from "react";
import { Download, Loader2, Pause, Play } from "@/components/icons";
import { cn } from "@/lib/utils";

/** One sound at a time: starting a player (or a voice sample) pauses the one playing. */
let playing: HTMLAudioElement | null = null;
export function claimPlayback(el: HTMLAudioElement) {
  if (playing && playing !== el) playing.pause();
  playing = el;
}

const time = (s: number) => {
  const t = Math.max(0, Math.round(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/**
 * Compact player: play / pause, a bar to seek, the time, and an optional
 * download (`download` = file name, its extension comes from the file).
 */
export function AudioPlayer({ src, download, className }: { src: string; download?: string; className?: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || !length) return;
    const r = e.currentTarget.getBoundingClientRect();
    el.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * length;
    setAt(el.currentTime);
  };
  return (
    <div className={cn("nodrag nowheel flex items-center gap-2", className)}>
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onPlay={(e) => {
          claimPlayback(e.currentTarget);
          setOn(true);
        }}
        onPause={() => setOn(false)}
        onEnded={() => setOn(false)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
        onDurationChange={(e) => setLength(e.currentTarget.duration)}
      />
      <button
        type="button"
        aria-label={on ? "Pause" : "Écouter"}
        onClick={() => (on ? ref.current?.pause() : void ref.current?.play())}
        className="press grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-background"
      >
        {on ? <Pause className="size-3" /> : <Play className="size-3 translate-x-px" />}
      </button>
      <div className="group relative h-4 flex-1 cursor-pointer" onPointerDown={seek} role="slider" aria-label="Position" aria-valuenow={Math.round(at)} aria-valuemax={Math.round(length)}>
        <div className="absolute top-1/2 right-0 left-0 h-1 -translate-y-1/2 rounded-full bg-white/10" />
        <div
          className="absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full bg-port-audio"
          style={{ width: `${length ? (at / length) * 100 : 0}%` }}
        />
      </div>
      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
        {time(at)} / {time(length)}
      </span>
      {download !== undefined && (
        <a
          href={`${src}?download=${encodeURIComponent(download)}`}
          download
          aria-label="Télécharger"
          title="Télécharger le fichier"
          className="press grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-surface hover:text-foreground"
        >
          <Download className="size-3.5" />
        </a>
      )}
    </div>
  );
}

/** Plays a short sample (a voice's free preview); a second click stops it. */
export function SampleButton({ src, className }: { src: string; className?: string }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "on">("idle");
  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (state !== "idle") {
      ref.current?.pause();
      setState("idle");
      return;
    }
    const el = (ref.current ??= new Audio(src));
    el.onplaying = () => setState("on");
    el.onpause = el.onended = el.onerror = () => setState("idle");
    claimPlayback(el);
    el.currentTime = 0;
    setState("loading");
    void el.play().catch(() => setState("idle"));
  };
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={state === "idle" ? "Écouter un extrait" : "Arrêter l'extrait"}
      title="Écouter un extrait (gratuit)"
      onClick={toggle}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && toggle(e as unknown as React.MouseEvent)}
      className={cn(
        "press grid size-6 shrink-0 place-items-center rounded-full",
        state === "idle" ? "bg-surface-3 text-foreground hover:bg-white/15" : "bg-port-audio text-black",
        className,
      )}
    >
      {state === "loading" ? <Loader2 className="size-3 animate-spin" /> : state === "on" ? <Pause className="size-2.5" /> : <Play className="size-2.5 translate-x-px" />}
    </span>
  );
}
