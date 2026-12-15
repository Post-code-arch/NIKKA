/**
 * What Claude changed through the MCP server, so the open app follows it: a
 * revision bumped on every write (the app reloads the project), and the
 * project Claude asked to show (the app switches to it).
 */
interface Activity {
  revision: number;
  focus: { projectId: string; seq: number } | null;
}

const g = globalThis as { __nikkaMcpActivity?: Activity };
const state = (): Activity => (g.__nikkaMcpActivity ??= { revision: 0, focus: null });

export function touched(): void {
  state().revision++;
}

export function focusProject(projectId: string): void {
  const s = state();
  s.revision++;
  s.focus = { projectId, seq: (s.focus?.seq ?? 0) + 1 };
}

export function activity(): Activity {
  const s = state();
  return { revision: s.revision, focus: s.focus };
}
