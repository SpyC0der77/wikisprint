// Run history in this browser's localStorage (all a guest has, plus a local copy for signed-in players).
import { DEFAULTS, cleanSettings, type Settings } from "./settings-data";
import type { Run } from "./model";

export const KEY = "wikisprint.lakebed.v1";
export const LEGACY_KEY = "wikisprint.legacy.v1";
/** Runs a guest keeps in the database (the server's GUEST_RUNS). */
export const GUEST_SERVER_RUNS = 50;

export const readLocal = (): { runs: Run[]; settings: Settings } => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const runs: Run[] = Array.isArray(value.runs) ? value.runs : [];
    try {
      const stored = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "{}") as Record<string, { broken?: boolean; at?: number }>;
      for (const run of runs) {
        const verdict = stored[run.id];
        if (verdict?.broken) run.legacy = true;
        if (typeof verdict?.at === "number") run.legacyAt = verdict.at;
      }
      localStorage.removeItem(LEGACY_KEY);
    } catch {}
    return { runs, settings: cleanSettings(value.settings) };
  } catch { return { runs: [], settings: DEFAULTS }; }
};
export const writeLocal = (runs: Run[], settings: Settings) => { try { localStorage.setItem(KEY, JSON.stringify({ runs: runs.slice(0, 500), settings })); } catch {} };
/** Every run from all sources, newest first; a later source wins for the same run id. */
export function mergeRuns(...sources: Run[][]): Run[] {
  return [...new Map(sources.flat().map((run) => [run.id, run])).values()].sort((a, b) => b.startedAt - a.startedAt);
}
