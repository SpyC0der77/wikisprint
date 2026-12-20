// Shared client-side types and pure helpers for runs, stats, and boards.
import type { Settings } from "./settings-data";

export type Mode = "sprint" | "zen";
export type Rules = Settings["rules"];
// Internal ids stay as they were so existing leaderboards keep their keys: "classic" is casual, "nofind" is normal.
export const RULES: [Rules, string][] = [["classic", "casual"], ["nofind", "normal"], ["links", "link list"]];
export const rulesLabel = (rules: Rules) => RULES.find(([value]) => value === rules)?.[1] ?? "casual";
export const runRules = (run: Run): Rules => run.rules ?? "classic";
export type Outcome = "finished" | "quit" | "time" | "clicks";
// via: the link clicked, when it redirected to another title. back: a browser-back step rather than a link click.
export type Step = { title: string; at: number; via?: string; back?: boolean };
export type Run = { id: string; from: string; to: string; mode: Mode; rules?: Rules; startedAt: number; timeMs: number; outcome: Outcome; steps: Step[]; daily?: string; legacy?: boolean; legacyAt?: number; start?: { at: number; token: string } };
export type PreparedPair = { from: string; to: string };
export type DailyPair = { date: string; from: string; to: string };

export const formatTime = (ms: number, decimals = 1) => (ms / 1000).toFixed(decimals);
export const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
// Classic boards keep their original keys; other modes get a prefix so their times never mix.
export const rulesPrefix = (rules: Rules) => (rules === "classic" ? "" : `${rules}/`);
export const dailyBoard = (date: string, rules: Rules) => `${rulesPrefix(rules)}daily:${date}`;
export const pairBoard = (from: string, to: string, rules: Rules) => `${rulesPrefix(rules)}pair:${from}|${to}`;
export function boardForRun(run: Run) {
  return run.daily ? dailyBoard(run.daily, runRules(run)) : pairBoard(run.steps[0]?.title ?? run.from, run.steps[run.steps.length - 1]?.title ?? run.to, runRules(run));
}
export const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`;
export const choose = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)];
export const pairSettingsKey = (settings: Settings) => JSON.stringify([settings.pool, settings.list, settings.listFor, settings.avoidDirect, settings.banned, settings.descriptions]);

export function computeStats(runs: Run[]) {
  const finished = runs.filter((run) => run.outcome === "finished");
  const recentTimes = finished.slice(0, 10).map((run) => run.timeMs).sort((a, b) => a - b);
  const bestByPair = new Map<string, number>();
  const pairCounts = new Map<string, number>();
  for (const run of finished) {
    const key = `${runRules(run)}:${run.from}→${run.to}`;
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    bestByPair.set(key, Math.min(bestByPair.get(key) ?? Infinity, run.timeMs));
  }
  for (const [key, count] of pairCounts) if (count < 2) bestByPair.delete(key);
  const byMode = (value: Mode) => {
    const list = runs.filter((run) => run.mode === value);
    const wins = list.filter((run) => run.outcome === "finished").length;
    return { total: list.length, percent: list.length ? Math.round((wins / list.length) * 100) : 0 };
  };
  return {
    total: runs.length,
    wins: finished.length,
    winRate: runs.length ? Math.round((finished.length / runs.length) * 100) : 0,
    bestTime: finished.length ? Math.min(...finished.map((run) => run.timeMs)) : null,
    bestTimeId: finished.length ? finished.reduce((best, run) => (run.timeMs < best.timeMs ? run : best)).id : null,
    recentMedian: recentTimes.length ? recentTimes[Math.floor(recentTimes.length / 2)] : null,
    bestClicks: finished.length ? Math.min(...finished.map((run) => run.steps.length - 1)) : null,
    ...dailyStreaks(runs),
    bestByPair,
    sprint: byMode("sprint"),
    zen: byMode("zen"),
  };
}
export type Stats = ReturnType<typeof computeStats>;

export function dailyStreaks(runs: Run[]) {
  const days = [...new Set(runs.filter((run) => run.daily && run.outcome === "finished").map((run) => run.daily as string))].sort();
  let best = 0, current = 0, last = "";
  for (const day of days) {
    const prev = new Date(`${last}T00:00:00Z`);
    prev.setUTCDate(prev.getUTCDate() + 1);
    current = last && dayKey(prev) === day ? current + 1 : 1;
    best = Math.max(best, current);
    last = day;
  }
  const alive = days.includes(dayKey()) || days.includes(dayKey(new Date(Date.now() - 86400000)));
  return { streak: alive ? current : 0, best };
}

export function pbCandidates(runs: Run[]): Run[] {
  const finished = runs.filter((run) => run.outcome === "finished");
  const counts = new Map<string, number>();
  const best = new Map<string, Run>();
  for (const run of finished) {
    const key = `${run.from}→${run.to}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const current = best.get(key);
    if (!current || run.timeMs < current.timeMs) best.set(key, run);
  }
  return [...best.entries()].filter(([key]) => (counts.get(key) ?? 0) >= 2).map(([, run]) => run);
}
