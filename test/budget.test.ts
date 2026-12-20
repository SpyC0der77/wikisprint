import { BUDGETS, DAILY_WRITES, RACE_PROGRESS_MAX, RACE_PROGRESS_MS_PER_RACER, isBudgetLevel, pickBudget, raceProgressGap } from "../shared/budget.ts";
import type { Budget, DayUsage } from "../shared/budget.ts";
import test from "node:test";
import assert from "node:assert/strict";

const HOUR = 3_600_000;
const DAY_START = Date.UTC(2026, 11, 19);
const at = (hours: number) => DAY_START + hours * HOUR;

test("budget levels expose their write pacing", () => {
  assert.equal(DAILY_WRITES, 1000);
  assert.equal(BUDGETS.easy.level, "easy");
  assert.equal(BUDGETS.easy.progressGapMs, 3_000);
  assert.equal(BUDGETS.busy.progressGapMs, 15_000);
  assert.equal(BUDGETS.tight.progressGapMs, null);
  assert.ok(BUDGETS.tight.flushMs > BUDGETS.busy.flushMs);
  assert.ok(BUDGETS.busy.flushMs > BUDGETS.easy.flushMs);
  assert.ok(BUDGETS.tight.urgentFlushMs > BUDGETS.busy.urgentFlushMs);
  assert.ok(BUDGETS.busy.urgentFlushMs > BUDGETS.easy.urgentFlushMs);
});

test("isBudgetLevel accepts only known levels", () => {
  assert.equal(isBudgetLevel("easy"), true);
  assert.equal(isBudgetLevel("busy"), true);
  assert.equal(isBudgetLevel("tight"), true);
  assert.equal(isBudgetLevel("off"), false);
  assert.equal(isBudgetLevel(null), false);
  assert.equal(isBudgetLevel({ level: "easy" }), false);
});

test("pickBudget starts easy and projects today's pace", () => {
  // No usage yet: projected writes are 0.
  assert.equal(pickBudget([], at(0)).level, "easy");
  assert.equal(pickBudget([{ writes: 0, players: 0 }], at(0)).level, "easy");

  // 6 hours in (a quarter of the day): 100 writes projects to 400, under half the cap.
  assert.equal(pickBudget([{ writes: 100, players: 2 }], at(6)).level, "easy");

  // 200 writes by 6 hours projects to 800, between 50% and 85%: busy.
  assert.equal(pickBudget([{ writes: 200, players: 2 }], at(6)).level, "busy");

  // 300 writes by 6 hours projects to 1200: tight.
  assert.equal(pickBudget([{ writes: 300, players: 2 }], at(6)).level, "tight");

  // Noon: 100 writes projects to 200 (easy), 250 to 500 (busy), 450 to 900 (tight).
  assert.equal(pickBudget([{ writes: 100, players: 1 }], at(12)).level, "easy");
  assert.equal(pickBudget([{ writes: 250, players: 1 }], at(12)).level, "busy");
  assert.equal(pickBudget([{ writes: 450, players: 1 }], at(12)).level, "tight");
});

test("pickBudget treats the first six hours as at least a quarter of the day", () => {
  // 1 hour in, 100 writes would project to 2400 without the minimum elapsed share.
  // With the quarter-day floor it projects to 400, so the level stays easy.
  assert.equal(pickBudget([{ writes: 100, players: 1 }], at(1)).level, "easy");
  // Same as the 6-hour projection.
  assert.equal(pickBudget([{ writes: 100, players: 1 }], at(1)).level, pickBudget([{ writes: 100, players: 1 }], at(6)).level);
});

test("pickBudget also uses the two previous days", () => {
  const today: DayUsage = { writes: 10, players: 1 };
  assert.equal(pickBudget([today, { writes: 400, players: 10 }, { writes: 400, players: 10 }], at(6)).level, "easy");
  assert.equal(pickBudget([today, { writes: 600, players: 10 }, { writes: 600, players: 10 }], at(6)).level, "busy");
  assert.equal(pickBudget([today, { writes: 900, players: 10 }, { writes: 900, players: 10 }], at(6)).level, "tight");
});

test("pickBudget turns tight near the 50% and 15% remaining thresholds", () => {
  // Projected exactly 500 is not under half, so busy while more than half remains.
  assert.equal(pickBudget([{ writes: 250, players: 1 }], at(12)).level, "busy");
  // Projected exactly 850 is not under 85%, so tight.
  assert.equal(pickBudget([{ writes: 425, players: 1 }], at(12)).level, "tight");

  // Few projected writes, but less than half the day's writes remain: busy.
  assert.equal(pickBudget([{ writes: 500, players: 1 }, { writes: 1, players: 1 }, { writes: 1, players: 1 }], at(23)).level, "busy");
  // Less than 15% remains: tight regardless of pace.
  assert.equal(pickBudget([{ writes: 851, players: 1 }, { writes: 1, players: 1 }, { writes: 1, players: 1 }], at(1)).level, "tight");
  // Exactly 150 left is not more than 15%.
  assert.equal(pickBudget([{ writes: 850, players: 1 }, { writes: 1, players: 1 }, { writes: 1, players: 1 }], at(1)).level, "tight");
});

test("pickBudget falls back to a small per-player default when there is no history", () => {
  // No players today or in past days: the projection is based on a 0 player count, so today's pace wins.
  assert.equal(pickBudget([{ writes: 0, players: 0 }], at(23)).level, "easy");
  // Today has writes but no recorded players (e.g. legacy rows): still projects from writes.
  assert.equal(pickBudget([{ writes: 300, players: 0 }], at(6)).level, "tight");
});

test("race progress gap scales with racers and budget", () => {
  const easy = BUDGETS.easy, busy = BUDGETS.busy, tight = BUDGETS.tight;
  // Tight sends no progress.
  assert.equal(raceProgressGap(tight, 0), null);
  assert.equal(raceProgressGap(tight, 2), null);
  assert.equal(raceProgressGap(tight, 8), null);
  // Alone (or less than two racers) there is nobody watching.
  assert.equal(raceProgressGap(easy, 0), null);
  assert.equal(raceProgressGap(easy, 1), null);
  assert.equal(raceProgressGap(busy, 1), null);

  // Easy: max(3s, racers * 2.5s).
  assert.equal(raceProgressGap(easy, 2), 5_000);
  assert.equal(raceProgressGap(easy, 3), 7_500);
  assert.equal(raceProgressGap(easy, 8), 20_000);

  // Busy: the 15s base dominates until many racers.
  assert.equal(raceProgressGap(busy, 2), 15_000);
  assert.equal(raceProgressGap(busy, 6), 15_000);
  assert.equal(raceProgressGap(busy, 7), 17_500);
  assert.equal(RACE_PROGRESS_MS_PER_RACER, 2_500);
  assert.equal(RACE_PROGRESS_MAX, 24);

  // A custom budget object is honoured as-is.
  const custom: Budget = { level: "busy", progressGapMs: 100, flushMs: 0, urgentFlushMs: 0 };
  assert.equal(raceProgressGap(custom, 2), 5_000);
  assert.equal(raceProgressGap(custom, 1), null);
});
