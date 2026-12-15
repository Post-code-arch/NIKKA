"use client";

import { useEffect } from "react";
import { inFlightCount, useProjectStore } from "@/lib/store/project-store";

type Activity = { revision: number; focus: { projectId: string; seq: number } | null };

/**
 * Loads projects once and keeps the current project fresh while jobs run. Also
 * follows Claude: what it changes through MCP is reloaded, the project it shows
 * comes to the screen, and a link it gives (?project=…) opens that project.
 */
export function ProjectSync() {
  const loadProjects = useProjectStore((s) => s.loadProjects);
  const refresh = useProjectStore((s) => s.refresh);
  const currentProjectId = useProjectStore((s) => s.currentProjectId);
  const pending = useProjectStore((s) => inFlightCount(s.project));

  useEffect(() => {
    const url = new URL(window.location.href);
    const linked = url.searchParams.get("project");
    if (linked) {
      url.searchParams.delete("project");
      window.history.replaceState(window.history.state, "", url);
    }
    void loadProjects().then(() => {
      const { projects, currentProjectId: current, selectProject } = useProjectStore.getState();
      if (linked && linked !== current && projects.some((p) => p.id === linked)) void selectProject(linked);
    });
  }, [loadProjects]);

  useEffect(() => {
    void refresh();
  }, [currentProjectId, refresh]);

  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => {
      void fetch("/api/jobs?active=1").finally(() => void refresh());
    }, 1500);
    return () => clearInterval(t);
  }, [pending, refresh]);

  useEffect(() => {
    let last: Activity | null = null;
    let busy = false;
    const poll = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const res = await fetch("/api/mcp/activity", { cache: "no-store" });
        if (!res.ok) return;
        const now = (await res.json()) as Activity;
        // The first answer is the baseline: what happened before this page opened is already on it.
        if (last && now.revision !== last.revision) {
          const store = useProjectStore.getState();
          await store.loadProjects();
          const focus = now.focus;
          if (focus && focus.seq !== last.focus?.seq && focus.projectId !== store.currentProjectId) await store.selectProject(focus.projectId);
          else await store.refresh();
        }
        last = now;
      } catch {
        // NIKKA restarting: try again on the next tick.
      } finally {
        busy = false;
      }
    };
    void poll();
    const t = setInterval(poll, 2500);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", poll);
    };
  }, []);

  return null;
}
