"use client";

import { useEffect, useRef, useState } from "react";
import { Download, X } from "@/components/icons";
import { IconPill, pillClass } from "@/components/ui/pill";
import { cn } from "@/lib/utils";
import { Step } from "./mobile-access";

/**
 * Plugs NIKKA into the Claude app on this Mac: one extension to download and
 * double-click. Claude then reads and changes the projects (through /api/mcp),
 * and this window follows. Shown from the sidebar's « Piloter avec Claude ».
 */
export function ClaudeAccessCard({ onClose, className }: { onClose: () => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  // Mounted on a click only (never server-rendered), so navigator is there.
  const [phone] = useState(() => /iPhone|iPad|Android/i.test(navigator.userAgent));

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [onClose]);

  return (
    <div
      ref={box}
      style={{ background: "var(--surface)" }}
      className={cn("island animate-pop w-80 p-3 text-xs", className)}
      role="dialog"
      aria-label="Piloter NIKKA avec Claude"
    >
      <div className="mb-2 flex items-center justify-between">
        <span>Piloter NIKKA avec Claude</span>
        <IconPill aria-label="Fermer" className="size-6 bg-transparent" onClick={onClose}>
          <X />
        </IconPill>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Branche NIKKA à l&apos;app Claude de ce Mac : dans une conversation, Claude écrit le brief, monte le storyboard et lance les générations. Cette
        fenêtre suit ses changements en direct.
      </p>
      {phone ? (
        <p className="mt-3 rounded-md bg-surface-2 p-2 text-[11px]">À faire depuis le Mac où tourne NIKKA, avec l&apos;app Claude installée.</p>
      ) : (
        <>
          <a href="/api/mcp/extension" download className={pillClass(true, "mt-3 w-full justify-center")}>
            <Download className="size-3.5" />
            Télécharger l&apos;extension
          </a>
          <ol className="mt-3 space-y-1.5 text-[11px]">
            <Step n={1}>
              Double-clique sur <span className="font-mono text-foreground">NIKKA.mcpb</span> : l&apos;app Claude s&apos;ouvre et propose de
              l&apos;installer.
            </Step>
            <Step n={2}>
              Clique sur <span className="text-foreground">Installer</span>, puis ouvre une nouvelle conversation.
            </Step>
            <Step n={3}>Demande, par exemple : « Crée un projet NIKKA et découpe ce brief en plans ».</Step>
          </ol>
        </>
      )}
      <ul className="mt-3 list-disc space-y-0.5 border-t border-border pt-2 pl-4 text-[10px] text-muted-foreground">
        <li>Rien de payant ne part sans que Claude t&apos;ait montré le coût et que tu l&apos;aies accepté.</li>
        <li>NIKKA doit tourner sur ce Mac ; s&apos;il est arrêté, l&apos;extension le démarre.</li>
        <li>Après une mise à jour de NIKKA, retélécharge l&apos;extension si de nouveaux outils sont annoncés.</li>
      </ul>
    </div>
  );
}
