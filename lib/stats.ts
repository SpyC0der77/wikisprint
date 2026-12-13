import type { Run } from "./runs";

export function formatTime(ms: number, decimals = 1) {
  const unit = 10 ** (3 - decimals);
  // Round down, so the clock never shows a time that hasn't passed yet.
  const total = (Math.floor(ms / unit) * unit) / 1000;
  const minutes = Math.floor(total / 60);
  const seconds = (total - minutes * 60).toFixed(decimals);
  return `${minutes}:${seconds.padStart(decimals ? decimals + 3 : 2, "0")}`;
}

export function formatDuration(ms: number) {
  const minutes = Math.floor(ms / 60_000);
  const parts = [Math.floor(minutes / 60), minutes % 60, Math.floor(ms / 1000) % 60];
  return parts.map((part) => String(part).padStart(2, "0")).join(":");
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(time: number) {
  const d = new Date(time);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

function previousDay(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d - 1, 12).getTime());
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Time spent on each article of a run. */
export function splits(run: Run) {
  return run.steps.map((step, i) => ({
    ...step,
    ms: (run.steps[i + 1]?.at ?? run.timeMs) - step.at,
  }));
}

export function bestFor(runs: Run[], from: string, to: string): Run | null {
  let best: Run | null = null;
  for (const run of runs) {
    if (run.outcome !== "finished" || run.from !== from || run.to !== to) continue;
    if (!best || run.timeMs < best.timeMs) best = run;
  }
  return best;
}

/** `runs` is newest first. */
export function summarize(runs: Run[], now: number) {
  const finished = runs.filter((run) => run.outcome === "finished");
  const times = finished.map((run) => run.timeMs);
  const clicks = finished.map((run) => run.steps.length - 1);
  const pick = (better: (a: Run, b: Run) => boolean) =>
    finished.reduce<Run | null>((best, run) => (!best || better(run, best) ? run : best), null);

  const days = new Map<string, number>();
  const visits = new Map<string, number>();
  for (const run of runs) {
    const key = dayKey(run.startedAt);
    days.set(key, (days.get(key) ?? 0) + 1);
    // The first article was dealt, not chosen.
    for (const step of run.steps.slice(1)) {
      if (!step.back) visits.set(step.title, (visits.get(step.title) ?? 0) + 1);
    }
  }

  let longestStreak = 0;
  let streak = 0;
  let last = "";
  for (const day of [...days.keys()].sort()) {
    streak = previousDay(day) === last ? streak + 1 : 1;
    longestStreak = Math.max(longestStreak, streak);
    last = day;
  }
  const today = dayKey(now);
  const currentStreak = last === today || last === previousDay(today) ? streak : 0;

  return {
    started: runs.length,
    finished: finished.length,
    playedMs: runs.reduce((sum, run) => sum + run.timeMs, 0),
    fastest: pick((a, b) => a.timeMs < b.timeMs),
    fewestClicks: pick((a, b) => a.steps.length < b.steps.length || (a.steps.length === b.steps.length && a.timeMs < b.timeMs)),
    averageMs: times.length ? average(times) : null,
    average10Ms: times.length ? average(times.slice(0, 10)) : null,
    medianMs: times.length ? median(times) : null,
    averageClicks: clicks.length ? average(clicks) : null,
    msPerClick: clicks.some(Boolean) ? times.reduce((a, b) => a + b, 0) / clicks.reduce((a, b) => a + b, 0) : null,
    totalClicks: runs.reduce((sum, run) => sum + run.steps.length - 1, 0),
    uniqueArticles: visits.size,
    topArticles: [...visits].sort((a, b) => b[1] - a[1]).slice(0, 10),
    currentStreak,
    longestStreak,
    days,
  };
}
