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
