// Run history in this browser's localStorage (all a guest has, plus a local copy for signed-in players).
import { DEFAULTS, cleanSettings, type Settings } from "./settings-data";
import type { Run } from "./model";

const KEY = "wikisprint.lakebed.v1";
const localKey = (userId: string) => `wikisprint.convex.${userId}`;
export const LEGACY_KEY = "wikisprint.legacy.v1";
export const readLocal = (userId: string, signedIn: boolean): { runs: Run[]; settings: Settings } => {
  try {
    const guestId = signedIn ? sessionStorage.getItem("wikisprint.upgrade") : null;
    const guest = guestId ? JSON.parse(localStorage.getItem(localKey(guestId)) ?? "{}") : {};
    const value = JSON.parse(localStorage.getItem(localKey(userId)) ?? localStorage.getItem(KEY) ?? "{}");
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
    return { runs: mergeRuns(guest.runs ?? [], runs), settings: cleanSettings(value.settings ?? guest.settings ?? DEFAULTS) };
  } catch { return { runs: [], settings: DEFAULTS }; }
};
export function writeLocal(userId: string, signedIn: boolean, runs: Run[], settings: Settings) {
  try {
    localStorage.setItem(localKey(userId), JSON.stringify({ runs: runs.slice(0, 500), settings }));
    localStorage.removeItem(KEY);
    if (signedIn) sessionStorage.removeItem("wikisprint.upgrade");
  } catch { /* Storage may be unavailable in private browsing. */ }
}
/** Every run from all sources, newest first; a later source wins for the same run id. */
export function mergeRuns(...sources: Run[][]): Run[] {
  return [...new Map(sources.flat().map((run) => [run.id, run])).values()].sort((a, b) => b.startedAt - a.startedAt);
}
