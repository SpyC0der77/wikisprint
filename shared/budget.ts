// The deploy gets 1000 writes (mutations) a day, shared by every player. The server watches how fast they're going
// and picks one of these levels; clients follow it for how often they save and how live races are.

export type BudgetLevel = "easy" | "busy" | "tight";

export type Budget = {
  level: BudgetLevel;
  /** Least time between a racer's progress updates; null sends none (opponents show up when they finish). */
  progressGapMs: number | null;
  /** How long ordinary saves (runs, settings) may wait on the device to be sent together. */
  flushMs: number;
  /** How long a run that changes a leaderboard someone can see may wait. */
  urgentFlushMs: number;
};

export const DAILY_WRITES = 1000;

export const BUDGETS: Record<BudgetLevel, Budget> = {
  easy: { level: "easy", progressGapMs: 3_000, flushMs: 3 * 60_000, urgentFlushMs: 5_000 },
  busy: { level: "busy", progressGapMs: 15_000, flushMs: 10 * 60_000, urgentFlushMs: 30_000 },
  tight: { level: "tight", progressGapMs: null, flushMs: 30 * 60_000, urgentFlushMs: 2 * 60_000 },
};

export const isBudgetLevel = (value: unknown): value is BudgetLevel => value === "easy" || value === "busy" || value === "tight";

const DAY_MS = 86_400_000;

/** One UTC day's writes and the players who wrote. */
export type DayUsage = { writes: number; players: number };

/**
 * Picks a budget level by projecting today's writes from today's pace and players so far, and from the two days
 * before. Close to the daily cap, clients save less often and races stop sending progress.
 * days[0] is today; the rest are earlier days, most recent first.
 */
export function pickBudget(days: DayUsage[], now: number): Budget {
  const [today = { writes: 0, players: 0 }, ...before] = days;
  const past = before.filter((day) => day.writes > 0);
  const pastWrites = past.reduce((sum, day) => sum + day.writes, 0);
  const pastPlayers = past.reduce((sum, day) => sum + day.players, 0);
  // Pace from the first hours of a UTC day is noisy, so treat the day as at least a quarter gone.
  const gone = Math.max((now % DAY_MS) / DAY_MS, 0.25);
  const perPlayer = today.players > 0 ? today.writes / today.players : pastPlayers > 0 ? pastWrites / pastPlayers : 3;
  const players = Math.max(today.players / gone, past.length ? pastPlayers / past.length : 0);
  const projected = Math.max(today.writes / gone, past.length ? pastWrites / past.length : 0, players * perPlayer);
  const left = DAILY_WRITES - today.writes;
  if (projected < DAILY_WRITES * 0.5 && left > DAILY_WRITES * 0.5) return BUDGETS.easy;
  if (projected < DAILY_WRITES * 0.85 && left > DAILY_WRITES * 0.15) return BUDGETS.busy;
  return BUDGETS.tight;
}

// A race's progress writes add up across racers, so each racer waits longer the more of them there are, and sends
// a limited number per race. Eight racers on the easy level send every 20 s instead of every 3 s.
/** Extra wait between progress updates for each racer in the race. */
export const RACE_PROGRESS_MS_PER_RACER = 2_500;
/** Most progress updates one racer sends in one race; after that, opponents see them again when they finish. */
export const RACE_PROGRESS_MAX = 24;

/** Least time between one racer's progress updates, or null to send none. */
export function raceProgressGap(budget: Budget, racers: number): number | null {
  if (budget.progressGapMs === null) return null;
  // Racing alone: nobody is watching the progress.
  if (racers <= 1) return null;
  return Math.max(budget.progressGapMs, racers * RACE_PROGRESS_MS_PER_RACER);
}
