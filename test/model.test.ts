import test from "node:test";
import assert from "node:assert/strict";
import {
  completedDailyDays, monthCalendar, runSummary, shareText, shiftMonth, type Run,
} from "../client/model.ts";

function makeRun(overrides: Partial<Run> = {}): Run {
  return {
    id: "run-1", from: "Paris", to: "Banana", mode: "sprint", startedAt: 1000, timeMs: 23400,
    outcome: "finished", steps: [{ title: "Paris", at: 0 }, { title: "France", at: 5000 }, { title: "Banana", at: 23400 }],
    ...overrides,
  };
}

test("runSummary formats a finished run as pair, clicks, then time", () => {
  assert.equal(runSummary(makeRun(), 1), "Paris → Banana · 2 clicks · 23.4s");
  assert.equal(runSummary(makeRun({ timeMs: 2000, steps: [{ title: "Paris", at: 0 }, { title: "Banana", at: 2000 }] }), 2), "Paris → Banana · 1 click · 2.00s");
});

test("runSummary uses canonical step titles and explains failed outcomes", () => {
  assert.equal(runSummary(makeRun({ timeMs: 1000, from: "paris", to: "banana", steps: [{ title: "Paris", at: 0 }, { title: "Banana", at: 1000 }] }), 0), "Paris → Banana · 1 click · 1s");
  assert.equal(runSummary(makeRun({ outcome: "clicks", timeMs: 12300 }), 1), "Paris → Banana · 2 clicks · out of clicks after 12.3s");
});

test("shareText appends mode and daily tags plus the challenge link", () => {
  const run = makeRun({ rules: "nofind", daily: "2026-12-19" });
  assert.equal(shareText(run, 1, "https://example.test/pair/Paris/Banana"), "Paris → Banana · 2 clicks · 23.4s · daily 2026-12-19 · normal\nhttps://example.test/pair/Paris/Banana");
  assert.equal(shareText(makeRun(), 1, ""), "Paris → Banana · 2 clicks · 23.4s");
});

test("monthCalendar lays out a month in Sunday-first weeks and pads with nulls", () => {
  // December 2026 starts on a Tuesday: two leading pads in a Sunday-first week, then 31 days.
  const cells = monthCalendar("2026-12");
  assert.equal(cells.length % 7, 0);
  assert.deepEqual(cells.slice(0, 4), [null, null, "2026-12-01", "2026-12-02"]);
  assert.equal(cells[2 + 30], "2026-12-31");
  assert.equal(cells.filter(Boolean).length, 31);
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
});

test("completedDailyDays marks only finished daily runs", () => {
  const days = completedDailyDays([
    makeRun({ id: "a", daily: "2026-12-18" }),
    makeRun({ id: "b", daily: "2026-12-17", outcome: "quit" }),
    makeRun({ id: "c" }),
    makeRun({ id: "d", daily: "2026-12-16" }),
  ]);
  assert.deepEqual([...days].sort(), ["2026-12-16", "2026-12-18"]);
});
