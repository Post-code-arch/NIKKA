"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Download, LayoutGrid, Loader2, Play, Plus, Upload, Wallet, X } from "@/components/icons";
import { IconPill, Island, Pill, pillClass } from "@/components/ui/pill";
import { formatUsd } from "@/lib/cost/estimate";
import { inFlightCount, useProjectStore } from "@/lib/store/project-store";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

const VIEWS = [
  { href: "/projects", label: "Projets" },
  { href: "/brief", label: "Brief" },
  { href: "/canvas", label: "Canvas" },
  { href: "/storyboard", label: "Storyboard" },
] as const;

function ProjectMenu({ onClose }: { onClose: () => void }) {
  const { projects, currentProjectId, selectProject, createProject, loadProjects } = useProjectStore();
  const [name, setName] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const current = projects.find((p) => p.id === currentProjectId);

  const importFile = async (file: File) => {
    setImporting(true);
    setImportError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/projects/import", { method: "POST", body: form });
      const body = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !body.id) throw new Error(body.error ?? "Import impossible");
      await loadProjects();
      await selectProject(body.id);
      onClose();
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  };
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);

  return (
    <div ref={ref} className="island absolute top-11 left-1/2 z-30 w-72 -translate-x-1/2 p-1.5 max-md:fixed max-md:top-14 max-md:right-3 max-md:left-3 max-md:w-auto max-md:translate-x-0">
      <div className="max-h-64 overflow-y-auto">
        {projects.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">Aucun projet</p>}
        {projects.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              void selectProject(p.id);
              onClose();
            }}
            className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-surface-2"
          >
            <span className="truncate">{p.name}</span>
            {p.id === currentProjectId && <Check className="size-3.5 text-muted-foreground" />}
          </button>
        ))}
      </div>
      <form
        className="mt-1 flex gap-1 border-t pt-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void createProject(name.trim()).then(onClose);
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nouveau projet…"
          className="h-8 min-w-0 flex-1 rounded-md bg-surface-2 px-2 text-xs outline-none placeholder:text-muted-foreground/60"
        />
        <IconPill type="submit" aria-label="Créer le projet" disabled={!name.trim()}>
          <Plus />
        </IconPill>
      </form>
      <div className="mt-1 border-t pt-1">
        <Link
          href="/projects"
          onClick={onClose}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-surface-2"
        >
          <LayoutGrid className="size-3.5 text-muted-foreground" />
          Gérer les projets…
        </Link>
        {current && (
          <a
            href={`/api/projects/${current.id}/export`}
            download
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-surface-2"
            title="Un fichier .nikka.zip avec tout le projet : storyboard, bible, canvas, prises et médias"
          >
            <Download className="size-3.5 text-muted-foreground" />
            <span className="truncate">Exporter « {current.name} »</span>
          </a>
        )}
        <label className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-surface-2">
          {importing ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : <Upload className="size-3.5 text-muted-foreground" />}
          {importing ? "Import en cours…" : "Importer un projet (.nikka.zip)…"}
          <input
            type="file"
            accept=".zip,application/zip"
            hidden
            disabled={importing}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = "";
            }}
          />
        </label>
        {importError && <p className="px-2 pb-1 text-[11px] text-destructive">{importError}</p>}
      </div>
    </div>
  );
}

export function TopBar() {
  const pathname = usePathname();
  const { projects, currentProjectId, project, selectProject } = useProjectStore();
  const pending = useProjectStore((s) => inFlightCount(s.project));
  const [menuOpen, setMenuOpen] = useState(false);

  const idx = projects.findIndex((p) => p.id === currentProjectId);
  const current = idx >= 0 ? projects[idx] : null;
  const go = (delta: number) => {
    if (projects.length === 0) return;
    const next = projects[(Math.max(idx, 0) + delta + projects.length) % projects.length];
    void selectProject(next.id);
  };
  const shotCount = project?.sequences.reduce((n, s) => n + s.shots.length, 0) ?? 0;
  const budget = project?.settings.budgetUsd;

  return (
    <header className="pointer-events-none relative z-40 grid shrink-0 grid-cols-[1fr_auto_1fr] items-start gap-4 px-4 pt-4 max-md:flex max-md:items-center max-md:gap-2 max-md:px-3 max-md:pt-3">
      <div className="pointer-events-auto flex items-center gap-3">
        <Link
          href="/storyboard"
          className="relative grid size-10 place-items-center"
          title={`NIKKA · version ${process.env.NEXT_PUBLIC_NIKKA_VERSION ?? "dev"}`}
        >
          <Logo />
          <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 font-mono text-[8px] whitespace-nowrap text-muted-foreground/60 max-md:hidden">
            {process.env.NEXT_PUBLIC_NIKKA_VERSION?.split(" · ")[0]}
          </span>
        </Link>
        <Island className="max-md:hidden">
          {VIEWS.map((v) => (
            <Link key={v.href} href={v.href} className={pillClass(pathname.startsWith(v.href))}>
              {v.label}
            </Link>
          ))}
        </Island>
      </div>

      <div className="pointer-events-auto relative flex flex-col items-center gap-3 max-md:min-w-0 max-md:flex-1 max-md:items-stretch">
        <div className="flex items-center gap-2 max-md:min-w-0">
          <IconPill aria-label="Projet précédent" className="max-md:hidden" disabled={projects.length < 2} onClick={() => go(-1)}>
            <ChevronLeft />
          </IconPill>
          <Island className="pr-1.5 max-md:min-w-0 max-md:flex-1">
            <button type="button" onClick={() => setMenuOpen((o) => !o)} className="flex min-w-0 items-center gap-1.5 px-3 text-xs max-md:flex-1">
              <span className={cn("max-w-56 truncate max-md:max-w-none max-md:flex-1 max-md:text-left", !current && "text-muted-foreground")}>
                {current?.name ?? "Choisir un projet"}
              </span>
              <ChevronDown className="size-3 text-muted-foreground" />
            </button>
            <IconPill
              aria-label="Fermer le projet"
              className="size-6 rounded-md bg-transparent"
              disabled={!current}
              onClick={() => void selectProject(null)}
            >
              <X />
            </IconPill>
          </Island>
          <IconPill aria-label="Projet suivant" className="max-md:hidden" disabled={projects.length < 2} onClick={() => go(1)}>
            <ChevronRight />
          </IconPill>
        </div>
        {menuOpen && <ProjectMenu onClose={() => setMenuOpen(false)} />}
        <span className="text-[11px] text-muted-foreground max-md:hidden">
          {project
            ? `${project.sequences.length} séquence${project.sequences.length > 1 ? "s" : ""} · ${shotCount} plan${shotCount > 1 ? "s" : ""}`
            : "Aucun projet ouvert"}
        </span>
      </div>

      <div className="pointer-events-auto flex flex-col items-end gap-3">
        <Island>
          <Pill className="bg-transparent text-foreground max-md:px-2" title="Générations en cours">
            {pending ? <Loader2 className="animate-spin" /> : <Play className="fill-current" />}
            <span className="max-md:hidden">File d&apos;attente</span>
          </Pill>
          <span className="grid h-8 min-w-8 place-items-center rounded-[10px] bg-surface-2 px-2 font-mono text-xs">
            {pending}
          </span>
        </Island>
        <Island className="px-3 py-1.5 text-xs max-md:hidden" title="Coût réel / estimé du projet">
          <Wallet className="size-3.5 text-muted-foreground" />
          <span className="text-muted-foreground">Projet</span>
          <span className="font-mono">{formatUsd(project?.cost.actualUsd ?? 0)}</span>
          {budget !== undefined && <span className="font-mono text-muted-foreground">/ {formatUsd(budget)}</span>}
        </Island>
      </div>
    </header>
  );
}
