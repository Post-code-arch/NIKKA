"use client";

import { BibleBody } from "@/components/bible/bible-panel";
import { Thumb } from "@/components/bible/view-thumb";
import { SideLabel, SidePanel } from "@/components/shell/side-panel";
import type { ShotStatus } from "@/db/schema";
import type { ProjectTree } from "@/lib/projects/queries";
import { useProjectStore } from "@/lib/store/project-store";
import { useUiStore } from "@/lib/store/ui-store";
import { cn } from "@/lib/utils";
import { STATUS_LABEL } from "./shot-card";

const STATUS_COLOR: Record<ShotStatus, string> = {
  to_write: "var(--muted-foreground)",
  to_generate: "var(--muted-foreground)",
  generating: "var(--port-image)",
  to_review: "var(--origin-proposed)",
  approved: "var(--origin-validated)",
};

/**
 * Storyboard's part of the sidebar (desktop): the plan list to move around a long
 * storyboard, or the bible (picked under « Storyboard » in the sidebar menu).
 */
export function StoryboardSide() {
  const project = useProjectStore((s) => s.project);
  const tab = useUiStore((s) => s.storyboardTab);
  if (!project) return null;
  const seconds = project.sequences.reduce((n, s) => n + s.shots.reduce((m, sh) => m + sh.durationSec, 0), 0);
  return (
    <SidePanel label={tab === "bible" ? "Bible" : "Plans"} className="px-3 pt-4 pb-2">
      {tab === "bible" ? (
        <BibleBody />
      ) : (
        <>
          <SideLabel className="flex items-baseline justify-between">
            <span>Plans</span>
            <span className="font-mono tracking-normal normal-case">{Math.round(seconds)} s</span>
          </SideLabel>
          <PlanList project={project} />
        </>
      )}
    </SidePanel>
  );
}

/** Image shown for a shot: its retained take, else its latest finished image. */
function cover(shot: ProjectTree["sequences"][number]["shots"][number], assets: ProjectTree["assets"]) {
  const images = shot.takes.filter((t) => t.status === "completed" && t.assetId && assets[t.assetId]?.kind === "image");
  return (images.find((t) => t.id === shot.selectedTakeId) ?? images[0])?.assetId ?? undefined;
}

function PlanList({ project }: { project: ProjectTree }) {
  const selected = useUiStore((s) => s.selectedShotId);
  const selectShot = useUiStore((s) => s.selectShot);
  const go = (id: string) => {
    selectShot(id);
    document.querySelector(`[data-shot-id="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  };
  if (project.sequences.length === 0) {
    return <p className="px-1 py-2 text-[11px] text-muted-foreground">Pas encore de plans : crée-les depuis le Brief ou avec « Séquence ».</p>;
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {project.sequences.map((seq, i) => {
        const seconds = seq.shots.reduce((n, s) => n + s.durationSec, 0);
        return (
          <section key={seq.id} className="mb-3">
            <h3 className="mb-1 flex items-baseline gap-1.5 px-1 text-[11px]">
              <span className="font-mono text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{seq.title.value || "Sans titre"}</span>
              <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                {seq.shots.length} · {Math.round(seconds)}s
              </span>
            </h3>
            {seq.shots.map((sh, j) => {
              const asset = cover(sh, project.assets);
              return (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() => go(sh.id)}
                  className={cn("mb-0.5 flex w-full items-center gap-2 rounded-md p-1 text-left hover:bg-surface-2", selected === sh.id && "bg-surface-2")}
                  title={`${STATUS_LABEL[sh.status]} · ${sh.description.value}`}
                >
                  <span className="w-7 shrink-0 font-mono text-[10px] text-muted-foreground">
                    {i + 1}.{j + 1}
                  </span>
                  <Thumb assetId={asset} className="h-[22px] w-10 shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-[11px]">{sh.description.value || "Sans action"}</span>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{sh.durationSec}s</span>
                  <span className="size-1.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[sh.status] }} aria-label={STATUS_LABEL[sh.status]} />
                </button>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
