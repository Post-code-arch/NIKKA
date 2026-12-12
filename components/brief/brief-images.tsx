"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "@/components/icons";
import type { BriefImage, DigestState } from "@/lib/digester/schemas";
import { assetUrl } from "@/lib/store/api";
import { cn } from "@/lib/utils";

/** Which entity an image goes to: the user's choice, else the LLM's link, else a file named after it. */
export function entityOfImage(state: DigestState, index: number): string | undefined {
  const im = state.images[index];
  if (!im) return undefined;
  if (im.entity !== undefined) return im.entity || undefined;
  const entities = state.treatment?.entities ?? [];
  const linked = entities.find((e) => e.images?.includes(index + 1));
  if (linked) return linked.name;
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (entities.some((e) => e.images)) return undefined;
  return entities.find((e) => im.name && norm(im.name).includes(norm(e.name)))?.name;
}

/**
 * Images given with the brief: product shots, a face, a logo, a mood. The LLM
 * reads them at analysis and links them to entities; validating the treatment
 * turns them into reference views. The link can be changed here.
 */
export function BriefImages({
  state,
  disabled,
  onChange,
  onAssign,
}: {
  state: DigestState;
  disabled: boolean;
  onChange: (images: { assetId: string; name?: string }[]) => Promise<void>;
  onAssign: (assetId: string, entity: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [over, setOver] = useState(false);
  const entities = state.treatment?.entities ?? [];
  const current = state.images.map((im) => ({ assetId: im.assetId, name: im.name }));

  const add = async (files: FileList | File[]) => {
    const list = [...files].filter((f) => f.type.startsWith("image/")).slice(0, 20 - state.images.length);
    if (!list.length) return;
    setUploading(true);
    try {
      const form = new FormData();
      for (const f of list) form.append("files", f);
      const res = await fetch("/api/assets", { method: "POST", body: form });
      const assets = (await res.json()) as { id: string }[];
      if (!Array.isArray(assets)) return;
      await onChange([...current, ...assets.map((a, i) => ({ assetId: a.id, name: list[i]?.name }))]);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className={cn("rounded-md border border-dashed p-2 transition-colors", over && "border-ring bg-surface")}
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) void add(e.dataTransfer.files);
      }}
    >
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">Images du brief · produit, modèle, logo, ambiance</span>
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => input.current?.click()}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-foreground/80 hover:bg-surface-2 disabled:opacity-50"
        >
          {uploading ? <Loader2 className="size-3 animate-spin" /> : <ImagePlus className="size-3" />} Ajouter
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {state.images.length === 0 ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          className="w-full rounded-md py-3 text-center text-[11px] text-muted-foreground hover:bg-surface"
        >
          Glisse tes images ici : NIKKA les lit et en fait les vues de la bible
        </button>
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {state.images.map((im: BriefImage, i) => {
            const entity = entityOfImage(state, i);
            return (
              <div key={im.assetId} className="group relative min-w-0" title={im.caption ?? im.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={assetUrl(im.assetId)} alt={im.subject ?? im.name ?? ""} className="aspect-square w-full rounded-md object-cover" />
                <span className="absolute top-1 left-1 rounded bg-black/60 px-1 font-mono text-[9px] text-white">{i + 1}</span>
                <button
                  type="button"
                  aria-label="Retirer l'image"
                  disabled={disabled}
                  onClick={() => void onChange(current.filter((c) => c.assetId !== im.assetId))}
                  className="absolute top-1 right-1 hidden size-4 place-items-center rounded-full bg-black/70 text-white group-hover:grid"
                >
                  <X className="size-3" />
                </button>
                {im.subject && <div className="mt-0.5 truncate text-[9px] text-muted-foreground">{im.subject}</div>}
                {entities.length > 0 && (
                  <select
                    value={im.entity !== undefined ? im.entity : "__auto"}
                    disabled={disabled}
                    onChange={(e) => onAssign(im.assetId, e.target.value === "__auto" ? null : e.target.value)}
                    className="mt-0.5 h-5 w-full rounded bg-surface px-0.5 text-[9px] outline-none"
                    aria-label={`Référence de l'image ${i + 1}`}
                  >
                    <option value="__auto">{entity && im.entity === undefined ? `→ ${entity}` : "auto"}</option>
                    {entities.map((e) => (
                      <option key={e.name} value={e.name}>
                        {e.name}
                      </option>
                    ))}
                    <option value="">aucune</option>
                  </select>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
