import { useEffect, useMemo, useState } from "preact/hooks";
import { Link } from "../routing";
import { Section, PageHead, LeaderboardBody, pairTitle } from "../ui";
import { dailyPairFor } from "../pairs";
import {
  RULES, completedDailyDays, dailyBoard, dayKey, formatTime, monthCalendar, rulesLabel, runRules, shiftMonth,
  type DailyPair, type Rules, type Run,
} from "../model";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
type LeaderboardMode = Rules | "daily";
const LEADERBOARD_MODES: [LeaderboardMode, string][] = [...RULES, ["daily", "daily"]];

export function LeaderboardsPage({ initialRules, date, runs, decimals, onPlayDaily }: {
  initialRules: Rules; date?: string; runs: Run[]; decimals: number; onPlayDaily: (pair: DailyPair, rules: Rules) => void;
}) {
  const [view, setView] = useState<LeaderboardMode>(initialRules);
  const today = dayKey();
  const day = date ?? today;
  const [month, setMonth] = useState(() => day.slice(0, 7));
  useEffect(() => { setMonth(day.slice(0, 7)); }, [day]);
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
  const rules: Rules = view === "daily" ? initialRules : view;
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
  const completed = useMemo(() => completedDailyDays(runs), [runs]);
  const cells = useMemo(() => monthCalendar(month), [month]);
  const [year, monthNumber] = month.split("-").map(Number);
  const monthLabel = new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
  const currentMonth = today.slice(0, 7);
  const dayNav = <nav class="day-nav" aria-label="Choose a day">
    <Link class="day-step" to={{ page: "leaderboards", date: shift(-1) }} aria-label="previous day" title="previous day">←</Link>
    <span class="day-label">{label}{day !== today && <small>{day}</small>}</span>
    {day < today ? <Link class="day-step" to={shift(1) === today ? { page: "leaderboards" } : { page: "leaderboards", date: shift(1) }} aria-label="next day" title="next day">→</Link> : <span class="day-step day-step-off" aria-hidden="true">→</span>}
  </nav>;
  const dailyTitle = day === today ? "today's" : `${label}'s`;
  const archive = <Section title="daily archive" aside={<span>● completed</span>}>
    <div class="panel daily-archive">
      <div class="cal-head">
        <button type="button" class="day-step cal-nav" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="previous month" title="previous month">←</button>
        <span class="cal-month">{monthLabel}</span>
        <button type="button" class="day-step cal-nav" onClick={() => setMonth((m) => shiftMonth(m, 1))} disabled={month >= currentMonth} aria-label="next month" title="next month">→</button>
      </div>
      <div class="cal-weekdays" aria-hidden="true">{WEEKDAYS.map((name, i) => <span key={i}>{name}</span>)}</div>
      <div class="cal-grid">
        {cells.map((cell, i) => {
          if (!cell) return <span key={`pad-${i}`} class="cal-day cal-pad" aria-hidden="true" />;
          const number = Number(cell.slice(8));
          if (cell > today) return <span key={cell} class="cal-day cal-off" aria-label={`${cell}, upcoming`}>{number}</span>;
          const classes = ["cal-day", cell === day ? "cal-selected" : "", cell === today ? "cal-today" : "", completed.has(cell) ? "cal-completed" : ""].filter(Boolean).join(" ");
          return <Link key={cell} class={classes} to={cell === today ? { page: "leaderboards" } : { page: "leaderboards", date: cell }}
            aria-label={`${cell}${cell === today ? ", today" : ""}${completed.has(cell) ? ", completed" : ""}`} aria-current={cell === day ? "date" : undefined}>
            {number}{completed.has(cell) && <span class="cal-dot" aria-hidden="true" />}
          </Link>;
        })}
      </div>
      <p class="daily-archive-note">{completed.size === 0 ? "Finish a daily pair to mark the day here." : `${completed.size} ${completed.size === 1 ? "day" : "days"} completed. Pick a past day to see its leaderboard or replay it.`}</p>
    </div>
  </Section>;
  const pairCard = daily.status === "done" && daily.pair ? <>
    <Link class="daily-pair-title" to={{ page: "pair", from: daily.pair.from, to: daily.pair.to }}>{pairTitle(daily.pair.from, daily.pair.to)}</Link>
    <span class="daily-pair-sub">{day === today ? "today's daily pair" : `daily pair for ${label} · archive`}</span>
  </> : <span class="daily-pair-sub">{daily.status === "failed" ? "The daily pair for this day couldn't be loaded." : "loading the daily pair…"}</span>;
  return <main class="content-page dash">
    <PageHead crumbs={[["play", { page: "play" }], ["leaderboards", { page: "leaderboards" }]]} title="leaderboards" meta="One daily pair for everyone, plus a board for every pair anyone has finished. Each mode has its own boards."
      actions={<div class="mode-switch" role="group" aria-label="Leaderboard mode">{LEADERBOARD_MODES.map(([value, name]) => <button type="button" aria-pressed={view === value} onClick={() => setView(value)}>{name}</button>)}</div>} />
    {view === "daily" ? <div class="dash-grid">
      <div class="dash-col">
        <Section title="daily" aside={dayNav}>
          <div class="panel">
            {day > today ? <p class="leaderboard-empty">That day hasn't happened yet.</p> : <div class="daily-pair-card daily-pair-card-standalone">{pairCard}</div>}
          </div>
        </Section>
        {day <= today && RULES.map(([rule, name]) => <Section key={rule} title={`daily · ${name}`} aside={daily.status === "done" && daily.pair ? <button type="button" class="daily-board-play" onClick={() => onPlayDaily(daily.pair!, rule)} aria-label={`play ${dailyTitle} daily in ${name} mode`}>play</button> : undefined}>
          <div class="panel">
            <LeaderboardBody board={dailyBoard(day, rule)} decimals={decimals} />
          </div>
        </Section>)}
      </div>
      <div class="dash-col">{archive}</div>
    </div> : <div class="dash-grid">
      <div class="dash-col">
        <Section title={`daily · ${rulesLabel(rules)}`} aside={dayNav}>
          <div class="panel">
            {day > today ? <p class="leaderboard-empty">That day hasn't happened yet.</p> : <>
              <div class="daily-pair-card">
                {pairCard}
                {daily.status === "done" && daily.pair && <button type="button" class="settings-action daily-play" onClick={() => onPlayDaily(daily.pair!, rules)}>{day === today ? "play today's daily" : `play ${label}'s daily`}</button>}
              </div>
              <LeaderboardBody board={dailyBoard(day, rules)} decimals={decimals} />
            </>}
          </div>
        </Section>
      </div>
      <div class="dash-col">
        {archive}
        <Section title={`your pairs · ${rulesLabel(rules)}`} aside={played.length ? <span>best · finishes</span> : undefined}>
          <div class="panel">
            {played.length === 0 ? <p class="leaderboard-empty">Finish a run in {rulesLabel(rules)} mode and its pair shows up here, with a link to its leaderboard.</p> : played.map((entry) => <Link class="history-row" to={{ page: "pair", from: entry.from, to: entry.to }}><span>{entry.from} → {entry.to}</span><span>{formatTime(entry.best, decimals)}s</span><span>{entry.count}×</span></Link>)}
          </div>
        </Section>
      </div>
    </div>}
  </main>;
}
