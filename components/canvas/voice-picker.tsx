"use client";

import { useCallback, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "@/components/icons";
import { SampleButton } from "@/components/media/audio-player";
import { Floating } from "@/components/ui/floating";
import { IconPill } from "@/components/ui/pill";
import type { Voice } from "@/lib/models/types";
import { cn } from "@/lib/utils";

const GENDER: Record<string, string> = { male: "homme", female: "femme", neutral: "neutre" };

/** "female · English (US)" — what the schema says about a voice, in French where it can. */
export function voiceDetails(v: Voice) {
  return [v.gender ? (GENDER[v.gender.toLowerCase()] ?? v.gender) : null, v.language].filter(Boolean).join(" · ");
}

/** Free sample of a voice, fetched and cached by the server (never from the browser to Atlas). */
export const previewUrl = (modelId: string, voiceId: string) =>
  `/api/voices/preview?model=${encodeURIComponent(modelId)}&voice=${encodeURIComponent(voiceId)}`;

/**
 * Voice selector of a voice-off node: the voices the model's schema lists,
 * each with its free sample when Atlas publishes one.
 */
export function VoicePicker({
  modelId,
  voices,
  value,
  onChange,
}: {
  modelId: string;
  voices: Voice[];
  value?: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const current = voices.find((v) => v.id === value);
  const query = q.trim().toLowerCase();
  const shown = voices.filter((v) => !query || `${v.name} ${v.id} ${voiceDetails(v)}`.toLowerCase().includes(query));
  return (
    <div className="nodrag relative">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-7 max-w-44 items-center gap-2 rounded-md bg-surface pr-2 pl-2.5 text-[11px] outline-none hover:bg-surface-2"
        title={current ? `${current.name}${voiceDetails(current) ? ` · ${voiceDetails(current)}` : ""}` : "Choisir une voix"}
      >
        <span className="truncate">{current?.name ?? "Choisir une voix"}</span>
        <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <Floating anchor={trigger} align="end" onClose={close} className="w-72 p-1.5 text-left">
          <div className="mb-1 flex items-center justify-between px-1.5 text-[10px] text-muted-foreground">
            {voices.length} voix · ▶ extrait gratuit
            <IconPill aria-label="Fermer" className="size-5 bg-transparent" onClick={() => setOpen(false)}>
              <X />
            </IconPill>
          </div>
          {voices.length > 8 && (
            <label className="mb-1 flex h-7 items-center gap-1.5 rounded-md bg-surface px-2">
              <Search className="size-3 text-muted-foreground" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Nom, langue, homme / femme…"
                aria-label="Chercher une voix"
                className="min-w-0 flex-1 bg-transparent text-[11px] outline-none placeholder:text-muted-foreground/50"
              />
            </label>
          )}
          <div className="nowheel max-h-72 overflow-y-auto">
            {shown.length === 0 && <p className="px-2 py-1 text-[10px] text-muted-foreground">Aucune voix ne correspond.</p>}
            {shown.map((v) => (
              <div
                key={v.id}
                className={cn("flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-surface-2", v.id === value && "bg-surface-2")}
              >
                {v.preview ? <SampleButton src={previewUrl(modelId, v.id)} /> : <span className="size-6 shrink-0" />}
                <button
                  type="button"
                  onClick={() => {
                    onChange(v.id);
                    setOpen(false);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px]">{v.name}</span>
                    {voiceDetails(v) && <span className="block truncate text-[9px] text-muted-foreground">{voiceDetails(v)}</span>}
                  </span>
                  {v.id === value && <Check className="size-3 shrink-0" />}
                </button>
              </div>
            ))}
          </div>
        </Floating>
      )}
    </div>
  );
}
