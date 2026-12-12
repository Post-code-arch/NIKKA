"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, FolderOpen, Loader2, MoreHorizontal, Pencil, Plus, Search, Trash2, Upload, Wallet } from "@/components/icons";
import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { IconPill, Pill } from "@/components/ui/pill";
import { formatUsd } from "@/lib/cost/estimate";
import type { ProjectCard } from "@/lib/projects/summary";
import { api, assetUrl } from "@/lib/store/api";
import { useProjectStore } from "@/lib/store/project-store";
import { cn } from "@/lib/utils";

function ago(ts: number) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  if (s < 86400 * 30) return `il y a ${Math.round(s / 86400)} j`;
  return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/**
 * Every project at a glance: cover, contents, spend, and what you do with a
 * project (open, rename, duplicate, export, budget, delete), plus new and import.
 */
export function ProjectsView() {
  const router = useRouter();
  const { currentProjectId, selectProject, loadProjects } = useProjectStore();
  const [cards, setCards] = useState<ProjectCard[] | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setCards(await api<ProjectCard[]>("/api/projects?details=1"));
    await loadProjects();
  }, [loadProjects]);
  useEffect(() => {
    void api<ProjectCard[]>("/api/projects?details=1").then(setCards);
  }, []);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const open = async (c: ProjectCard) => {
    await selectProject(c.id);
    router.push(c.shots > 0 ? "/storyboard" : "/brief");
  };

  const create = () =>
    run("create", async () => {
      const p = await api<{ id: string }>("/api/projects", { body: { name: name.trim() } });
      setName("");
      await selectProject(p.id);
      router.push("/brief");
    });

  const importFile = (file: File) =>
    run("import", async () => {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/projects/import", { method: "POST", body: form });
      const body = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !body.id) throw new Error(body.error ?? "Import impossible");
    });

  const shown = (cards ?? [])
    .filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, "fr") : b.updatedAt - a.updatedAt));
  const total = (cards ?? []).reduce((n, c) => n + c.spentUsd, 0);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-16 max-md:px-3 max-md:pb-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-5 flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <h1 className="text-lg">Projets</h1>
            <p className="text-[11px] text-muted-foreground">
              {cards ? `${plural(cards.length, "projet")} · ${formatUsd(total)} dépensés au total` : "Chargement…"}
            </p>
          </div>
          <label className="flex h-9 items-center gap-1.5 rounded-lg bg-surface px-2.5">
            <Search className="size-3.5 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher" className="w-36 bg-transparent text-xs outline-none" aria-label="Chercher un projet" />
          </label>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as "recent" | "name")}
            className="h-9 rounded-lg bg-surface px-2 text-xs outline-none"
            aria-label="Trier"
          >
            <option value="recent">Récents d&apos;abord</option>
            <option value="name">Par nom</option>
          </select>
          <label className={cn("flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-surface px-3 text-xs hover:bg-surface-2", busy === "import" && "opacity-60")}>
            {busy === "import" ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />} Importer
            <input
              type="file"
              accept=".zip,application/zip"
              hidden
              disabled={!!busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = "";
              }}
            />
          </label>
          <form
            className="flex items-center gap-1 max-md:w-full"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) void create();
            }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nom du nouveau projet"
              className="h-9 w-48 rounded-lg bg-surface px-2.5 text-xs outline-none placeholder:text-muted-foreground/60 max-md:w-auto max-md:min-w-0 max-md:flex-1"
              aria-label="Nom du nouveau projet"
            />
            <Button size="sm" type="submit" disabled={!name.trim() || !!busy}>
              <Plus /> Nouveau projet
            </Button>
          </form>
        </div>
        {error && <p className="mb-4 rounded-md bg-destructive/10 p-2 text-[11px] text-destructive">{error}</p>}

        {cards && shown.length === 0 && (
          <div className="grid place-items-center py-24 text-center text-xs text-muted-foreground">
            {cards.length === 0 ? "Aucun projet : crée le premier ou importe un fichier .nikka.zip." : `Aucun projet ne contient « ${q} ».`}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((c) => (
            <ProjectCardView
              key={c.id}
              card={c}
              current={c.id === currentProjectId}
              busy={busy?.endsWith(c.id) ? busy : null}
              onOpen={() => void open(c)}
              onRename={(n) => run(`rename:${c.id}`, () => api(`/api/projects/${c.id}`, { method: "PATCH", body: { name: n } }))}
              onDuplicate={() => run(`duplicate:${c.id}`, () => api(`/api/projects/${c.id}/duplicate`, { method: "POST" }))}
              onBudget={(usd) => run(`budget:${c.id}`, () => api(`/api/projects/${c.id}`, { method: "PATCH", body: { settings: { budgetUsd: usd } } }))}
              onDelete={() =>
                run(`delete:${c.id}`, async () => {
                  await api(`/api/projects/${c.id}`, { method: "DELETE" });
                  if (c.id === currentProjectId) await selectProject(null);
                })
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function ProjectCardView({
  card: c,
  current,
  busy,
  onOpen,
  onRename,
  onDuplicate,
  onBudget,
  onDelete,
}: {
  card: ProjectCard;
  current: boolean;
  busy: string | null;
  onOpen: () => void;
  onRename: (name: string) => Promise<void>;
  onDuplicate: () => Promise<void>;
  onBudget: (usd: number | null) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [budgeting, setBudgeting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setMenu(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);

  const over = c.budgetUsd !== null && c.spentUsd > c.budgetUsd;
  return (
    // No overflow-hidden on the card: it would cut the actions menu. The card with an
    // open menu goes above its neighbours (each island is its own stacking context).
    <div className={cn("island group relative flex flex-col p-0 transition-[translate,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_40px_rgba(0,0,0,0.55)]", current && "ring-1 ring-foreground/40", menu && "z-30")} data-project={c.name}>
      <button
        type="button"
        onClick={onOpen}
        className="relative block aspect-video w-full overflow-hidden rounded-t-[inherit] bg-surface-2"
        aria-label={`Ouvrir ${c.name}`}
      >
        {c.coverAssetId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={assetUrl(c.coverAssetId)} alt="" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        ) : (
          <span className="grid size-full place-items-center opacity-30">
            <Logo />
          </span>
        )}
        {current && <span className="absolute top-2 left-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] text-white">ouvert</span>}
        {busy && (
          <span className="absolute inset-0 grid place-items-center bg-black/40">
            <Loader2 className="size-5 animate-spin text-white" />
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="flex items-start gap-1">
          {renaming ? (
            <form
              className="min-w-0 flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget).get("name")?.toString().trim();
                setRenaming(false);
                if (v && v !== c.name) void onRename(v);
              }}
            >
              <input
                name="name"
                defaultValue={c.name}
                autoFocus
                onBlur={(e) => e.currentTarget.form?.requestSubmit()}
                className="h-7 w-full rounded-md bg-surface px-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
                aria-label="Nouveau nom"
              />
            </form>
          ) : (
            <button type="button" onClick={onOpen} className="min-w-0 flex-1 truncate text-left text-sm hover:underline">
              {c.name}
            </button>
          )}
          <div ref={box} className="relative">
            <IconPill aria-label={`Actions sur ${c.name}`} className="size-7 bg-transparent" onClick={() => setMenu((m) => !m)}>
              <MoreHorizontal />
            </IconPill>
            {menu && (
              <div className="island animate-pop absolute top-8 right-0 z-30 w-52 p-1 text-xs" style={{ background: "var(--surface)" }} role="menu">
                {[
                  { icon: <FolderOpen />, label: "Ouvrir", act: onOpen },
                  { icon: <Pencil />, label: "Renommer", act: () => setRenaming(true) },
                  { icon: <Copy />, label: "Dupliquer", act: () => void onDuplicate() },
                  { icon: <Wallet />, label: "Budget…", act: () => setBudgeting(true) },
                ].map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      m.act();
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-2 [&_svg]:size-3.5 [&_svg]:text-muted-foreground"
                  >
                    {m.icon} {m.label}
                  </button>
                ))}
                <a
                  href={`/api/projects/${c.id}/export`}
                  download
                  role="menuitem"
                  onClick={() => setMenu(false)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-2"
                >
                  <Download className="size-3.5 text-muted-foreground" /> Exporter (.nikka.zip)
                </a>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setConfirm(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="size-3.5" /> Supprimer…
                </button>
              </div>
            )}
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          {c.shots > 0 ? `${plural(c.sequences, "séquence")} · ${plural(c.shots, "plan")}` : "Pas encore de storyboard"}
          {c.references > 0 && ` · ${plural(c.references, "référence")}`}
          {c.canvasNodes > 0 && ` · canvas ${c.canvasNodes} nodes`}
        </p>
        <div className="mt-auto flex items-center justify-between pt-1 text-[11px]">
          <span className="text-muted-foreground">
            {ago(c.updatedAt)}
            {c.aspectRatio && <span className="ml-1.5 font-mono">{c.aspectRatio}</span>}
          </span>
          <span className={cn("font-mono", over ? "text-destructive" : "text-muted-foreground")} title="Dépensé / budget du projet">
            {formatUsd(c.spentUsd)}
            {c.budgetUsd !== null && ` / ${formatUsd(c.budgetUsd)}`}
          </span>
        </div>

        {budgeting && (
          <form
            className="flex items-center gap-1 pt-1"
            onSubmit={(e) => {
              e.preventDefault();
              const raw = new FormData(e.currentTarget).get("budget")?.toString().replace(",", ".").trim();
              setBudgeting(false);
              const v = raw ? Number(raw) : null;
              if (v === null || (Number.isFinite(v) && v >= 0)) void onBudget(v);
            }}
          >
            <span className="text-[11px] text-muted-foreground">Budget $</span>
            <input
              name="budget"
              defaultValue={c.budgetUsd ?? ""}
              autoFocus
              inputMode="decimal"
              placeholder="aucun"
              className="h-7 w-20 rounded-md bg-surface px-1.5 font-mono text-[11px] outline-none focus:ring-1 focus:ring-ring"
              aria-label="Budget du projet en dollars"
            />
            <Pill type="submit" className="h-7 text-[11px]">
              OK
            </Pill>
            <span className="text-[10px] text-muted-foreground">vide = sans limite</span>
          </form>
        )}

        {confirm && (
          <div className="mt-1 rounded-md bg-destructive/10 p-2 text-[11px]">
            <p>
              Supprimer <b>{c.name}</b> ? Le storyboard, la bible, le canvas et les résultats du projet disparaissent. Exporte-le avant si tu veux le garder.
            </p>
            <div className="mt-1.5 flex justify-end gap-1">
              <Pill className="h-7 text-[11px]" onClick={() => setConfirm(false)}>
                Annuler
              </Pill>
              <Pill
                className="h-7 bg-destructive/20 text-[11px] text-destructive hover:bg-destructive/30"
                onClick={() => {
                  setConfirm(false);
                  void onDelete();
                }}
              >
                <Trash2 /> Supprimer
              </Pill>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
