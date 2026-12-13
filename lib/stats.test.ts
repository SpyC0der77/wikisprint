import assert from "node:assert/strict";
import { test } from "node:test";
import type { Run } from "./runs.ts";
import { bestFor, formatDuration, formatTime, splits, summarize } from "./stats.ts";
import { THEMES, contrast, themeVars } from "./themes.ts";
import { articleTitle, readTitle } from "./titles.ts";

const DAY = 86_400_000;
const now = new Date(2026, 11, 13, 15).getTime();

function run(partial: Partial<Run>): Run {
  return {
    id: crypto.randomUUID(),
    from: "Coffee",
    to: "Napoleon",
    mode: "sprint",
    startedAt: now,
    timeMs: 10_000,
    outcome: "finished",
    steps: [{ title: "Coffee", at: 0 }, { title: "France", at: 4000 }, { title: "Napoleon", at: 10_000 }],
    ...partial,
  };
}

test("formatTime rounds down and pads", () => {
  assert.equal(formatTime(0), "0:00.0");
  assert.equal(formatTime(59_999), "0:59.9");
  assert.equal(formatTime(61_234, 2), "1:01.23");
  assert.equal(formatTime(125_900, 0), "2:05");
  assert.equal(formatDuration(3_725_000), "01:02:05");
});

test("articleTitle keeps articles and drops everything else", () => {
  assert.equal(articleTitle("/wiki/Albert_Einstein#Early_life"), "Albert Einstein");
  assert.equal(articleTitle("//en.wikipedia.org/wiki/AC/DC"), "AC/DC");
  assert.equal(articleTitle("/wiki/Star_Wars:_Episode_IV"), "Star Wars: Episode IV");
  assert.equal(articleTitle("/wiki/S%C3%A3o_Paulo"), "São Paulo");
  assert.equal(articleTitle("/wiki/Category:Coffee"), null);
  assert.equal(articleTitle("/wiki/File:Coffee.jpg"), null);
  assert.equal(articleTitle("/w/index.php?title=Nope&redlink=1"), null);
  assert.equal(articleTitle("https://fr.wikipedia.org/wiki/Paris"), null);
  assert.equal(readTitle(" https://en.wikipedia.org/wiki/Ice_cream "), "Ice cream");
  assert.equal(readTitle("ice cream"), "Ice cream");
});

test("splits add up to the run time", () => {
  assert.deepEqual(splits(run({})).map((s) => s.ms), [4000, 6000, 0]);
});

test("bestFor ignores quits and other pairs", () => {
  const best = run({ timeMs: 8000 });
  const runs = [run({}), best, run({ timeMs: 1000, outcome: "quit" }), run({ timeMs: 1, to: "Tea" })];
  assert.equal(bestFor(runs, "Coffee", "Napoleon"), best);
  assert.equal(bestFor(runs, "Tea", "Coffee"), null);
});

test("summarize counts streaks, averages and visits", () => {
  const stats = summarize(
    [
      run({ startedAt: now - DAY, timeMs: 20_000 }),
      run({ startedAt: now - 2 * DAY }),
      run({ startedAt: now - 9 * DAY, outcome: "quit", timeMs: 5000 }),
    ],
    now,
  );
  assert.equal(stats.started, 3);
  assert.equal(stats.finished, 2);
  assert.equal(stats.averageMs, 15_000);
  assert.equal(stats.msPerClick, 7500);
  assert.equal(stats.currentStreak, 2);
  assert.equal(stats.longestStreak, 2);
  assert.deepEqual(stats.topArticles[0], ["France", 3]);
  assert.equal(summarize([], now).fastest, null);
});

test("every theme has readable text", () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    const vars = themeVars(theme);
    assert.ok(contrast(theme.text, theme.bg) >= 4.5, `${name}: text`);
    assert.ok(contrast(theme.text, theme.alt) >= 4.5, `${name}: text on alt`);
    assert.ok(contrast(vars["--sub"], theme.bg) >= 4.5, `${name}: sub`);
    assert.ok(contrast(theme.main, theme.bg) >= 3, `${name}: main ${contrast(theme.main, theme.bg)}`);
    assert.ok(contrast(vars["--on-main"], theme.main) >= 3, `${name}: on-main`);
  }
});
