import { useEffect, useMemo, useState } from "preact/hooks";
import { Link } from "../routing";
import { Section, PageHead, ModeSwitch, LeaderboardBody, pairTitle } from "../ui";
import { dailyPairFor } from "../pairs";
import { dailyBoard, dayKey, formatTime, rulesLabel, runRules, type DailyPair, type Rules, type Run } from "../model";

export function LeaderboardsPage({ initialRules, date, runs, decimals }: { initialRules: Rules; date?: string; runs: Run[]; decimals: number }) {
  const [rules, setRules] = useState<Rules>(initialRules);
  const today = dayKey();
  const day = date ?? today;
  const [daily, setDaily] = useState<{ status: "loading" | "failed" | "done"; pair: DailyPair | null }>({ status: "loading", pair: null });
  useEffect(() => {
    if (day > today) return;
    let active = true;
    setDaily({ status: "loading", pair: null });
    dailyPairFor(day).then((pair) => { if (active) setDaily({ status: "done", pair }); }).catch(() => { if (active) setDaily({ status: "failed", pair: null }); });
    return () => { active = false; };
  }, [day]);
  const shift = (days: number) => { const next = new Date(`${day}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + days); return dayKey(next); };
  const label = day === today ? "today" : shift(1) === today ? "yesterday" : new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });
  const played = useMemo(() => {
    const pairs = new Map<string, { from: string; to: string; best: number; count: number }>();
    for (const run of runs) {
      if (run.outcome !== "finished" || runRules(run) !== rules) continue;
      const from = run.steps[0]?.title ?? run.from, to = run.steps[run.steps.length - 1]?.title ?? run.to, key = `${from}|${to}`;
      const entry = pairs.get(key);
      if (entry) { entry.best = Math.min(entry.best, run.timeMs); entry.count++; }
      else pairs.set(key, { from, to, best: run.timeMs, count: 1 });
    }
    return [...pairs.values()].slice(0, 15);
  }, [runs, rules]);
  const dayNav = <nav class="day-nav" aria-label="Choose a day">
    <Link class="day-step" to={{ page: "leaderboards", date: shift(-1) }} aria-label="previous day" title="previous day">←</Link>
    <span class="day-label">{label}{day !== today && <small>{day}</small>}</span>
    {day < today ? <Link class="day-step" to={shift(1) === today ? { page: "leaderboards" } : { page: "leaderboards", date: shift(1) }} aria-label="next day" title="next day">→</Link> : <span class="day-step day-step-off" aria-hidden="true">→</span>}
  </nav>;
  return <main class="content-page dash">
    <PageHead crumbs={[["play", { page: "play" }], ["leaderboards", { page: "leaderboards" }]]} title="leaderboards" meta="One daily pair for everyone, plus a board for every pair anyone has finished. Each mode has its own boards."
      actions={<ModeSwitch value={rules} onChange={setRules} label="Leaderboard mode" />} />
    <div class="dash-grid">
      <div class="dash-col">
        <Section title={`daily · ${rulesLabel(rules)}`} aside={dayNav}>
          <div class="panel">
            {day > today ? <p class="leaderboard-empty">That day hasn't happened yet.</p> : <>
              <div class="daily-pair-card">
                {daily.status === "done" && daily.pair ? <>
                  <Link class="daily-pair-title" to={{ page: "pair", from: daily.pair.from, to: daily.pair.to }}>{pairTitle(daily.pair.from, daily.pair.to)}</Link>
                  <span class="daily-pair-sub">{day === today ? "today's daily pair" : `daily pair for ${label}`}</span>
                </> : <span class="daily-pair-sub">{daily.status === "failed" ? "The daily pair for this day couldn't be loaded." : "loading the daily pair…"}</span>}
              </div>
              <LeaderboardBody board={dailyBoard(day, rules)} decimals={decimals} />
            </>}
          </div>
        </Section>
      </div>
      <div class="dash-col">
        <Section title={`your pairs · ${rulesLabel(rules)}`} aside={played.length ? <span>best · finishes</span> : undefined}>
          <div class="panel">
            {played.length === 0 ? <p class="leaderboard-empty">Finish a run in {rulesLabel(rules)} mode and its pair shows up here, with a link to its leaderboard.</p> : played.map((entry) => <Link class="history-row" to={{ page: "pair", from: entry.from, to: entry.to }}><span>{entry.from} → {entry.to}</span><span>{formatTime(entry.best, decimals)}s</span><span>{entry.count}×</span></Link>)}
          </div>
        </Section>
      </div>
    </div>
  </main>;
}
