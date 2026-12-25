import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api, convex, useQuery } from "../api";
import { Link } from "../routing";
import { Section, PageHead, ModeSwitch, LeaderboardBody, pairTitle, ArrowRightIcon, PairText } from "../ui";
import { ArticleSearch } from "../article-search";
import { checkPair, cachedDailyPair, dailyPairFor } from "../pairs";
import { popularPairsFor, type PopularPair } from "../popular-pairs";
import { cleanTitle } from "../wiki";
import {
  RULES, boardHeading, completedDailyDays, dailyBoard, dayKey, formatTime, monthCalendar, pairBoard, plural, rulesLabel, runRules, shiftMonth,
  type DailyPair, type Rules, type Run,
} from "../model";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
type View = "daily" | "pair";

function PairFinishers({ from, to, rules }: { from: string; to: string; rules: Rules }) {
  const data = useQuery(api.game.leaderboard, { board: pairBoard(from, to, rules) });
  return <span>{data ? plural(data.total, "finisher") : "…"}</span>;
}

export function LeaderboardsPage({ initialRules, date, runs, decimals, onPlayDaily }: {
  initialRules: Rules; date?: string; runs: Run[]; decimals: number; onPlayDaily: (pair: DailyPair, rules: Rules) => void;
}) {
  const [rules, setRules] = useState<Rules>(initialRules);
  const [view, setView] = useState<View>("daily");
  const today = dayKey();
  const day = date ?? today;
  const shift = (days: number) => { const next = new Date(`${day}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + days); return dayKey(next); };
  const [month, setMonth] = useState(() => day.slice(0, 7));
  useEffect(() => { setMonth(day.slice(0, 7)); }, [day]);
  const [dailyState, setDailyState] = useState<{ date: string; status: "loading" | "failed" | "done"; pair: DailyPair | null }>({ date: day, status: "loading", pair: null });
  const cachedDaily = cachedDailyPair(day);
  const daily = dailyState.date === day && dailyState.status === "done" ? dailyState : cachedDaily ? { status: "done" as const, pair: cachedDaily } : dailyState.date === day ? dailyState : { status: "loading" as const, pair: null };
  useEffect(() => {
    if (day > today || cachedDailyPair(day)) return;
    let active = true;
    setDailyState({ date: day, status: "loading", pair: null });
    dailyPairFor(day).then((pair) => { if (active) setDailyState({ date: day, status: "done", pair }); }).catch(() => { if (active) setDailyState({ date: day, status: "failed", pair: null }); });
    return () => { active = false; };
  }, [day, today]);
  useEffect(() => {
    if (view !== "daily" || day > today) return;
    for (const adjacent of [shift(-1), shift(1)]) if (adjacent <= today) preloadDate(adjacent);
  }, [view, day, today]);
  const [pairFrom, setPairFrom] = useState("");
  const [pairTo, setPairTo] = useState("");
  const [pairView, setPairView] = useState<{ from: string; to: string } | null>(null);
  const [pairLookup, setPairLookup] = useState<"idle" | "loading" | "failed">("idle");
  const [pairError, setPairError] = useState("");
  const [suggestions, setSuggestions] = useState<{ status: "idle" | "loading" | "done"; pairs: PopularPair[] }>({ status: "idle", pairs: [] });
  const suggestionsRequested = useRef(false);
  const preloadedDates = useRef(new Map<string, number>());
  function preloadDate(date: string) {
    if (date > today) return;
    const now = Date.now();
    if (now - (preloadedDates.current.get(date) ?? 0) < 30_000) return;
    preloadedDates.current.set(date, now);
    void dailyPairFor(date).catch(() => {});
    for (const [mode] of RULES) convex.prewarmQuery({ query: api.game.leaderboard, args: { board: dailyBoard(date, mode) }, extendSubscriptionFor: 60_000 });
  }
  useEffect(() => {
    if (view !== "pair" || suggestionsRequested.current) return;
    suggestionsRequested.current = true;
    setSuggestions({ status: "loading", pairs: [] });
    popularPairsFor(today)
      .then((pairs) => setSuggestions({ status: "done", pairs }))
      .catch(() => setSuggestions({ status: "done", pairs: [] }));
  }, [view, today]);
  async function showPair(from = pairFrom, to = pairTo) {
    const a = cleanTitle(from), b = cleanTitle(to);
    if (!a || !b) { setPairError("Enter both a start and a target article."); return; }
    if (a === b) { setPairError("Choose two different articles."); return; }
    setPairError("");
    setPairLookup("loading");
    try {
      const checked = await checkPair(a, b);
      if (!checked) { setPairError("Couldn't find both of those articles on Wikipedia."); setPairLookup("failed"); return; }
      if (checked.from === checked.to) { setPairError("Choose two different articles."); setPairLookup("failed"); return; }
      setPairFrom(checked.from);
      setPairTo(checked.to);
      setPairView({ from: checked.from, to: checked.to });
      setPairLookup("idle");
    } catch {
      setPairError("Couldn't reach Wikipedia to check that pair.");
      setPairLookup("failed");
    }
  }
  function chooseSuggestion(pair: PopularPair) {
    setPairFrom(pair.from);
    setPairTo(pair.to);
    setPairView({ from: pair.from, to: pair.to });
    setPairLookup("idle");
    setPairError("");
  }
  const label = day === today ? "today" : shift(1) === today ? "yesterday" : new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });
  const playDailyLabel = label === "today" ? "play today's daily" : label === "yesterday" ? "play yesterday's daily" : "play that day's daily";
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
    <Link class="day-step" to={{ page: "leaderboards", date: shift(-1) }} aria-label="previous day" title="previous day"><ArrowRightIcon class="day-arrow flip-x" /></Link>
    <span class="day-label">{label}</span>
    {day < today ? <Link class="day-step" to={shift(1) === today ? { page: "leaderboards" } : { page: "leaderboards", date: shift(1) }} aria-label="next day" title="next day"><ArrowRightIcon class="day-arrow" /></Link> : <span class="day-step day-step-off" aria-hidden="true"><ArrowRightIcon class="day-arrow" /></span>}
  </nav>;
  const archive = <Section title="daily archive" aside={<span>● completed</span>}>
    <div class="panel daily-archive">
      <div class="cal-head">
        <button type="button" class="day-step cal-nav" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="previous month" title="previous month"><ArrowRightIcon class="day-arrow flip-x" /></button>
        <span class="cal-month">{monthLabel}</span>
        <button type="button" class="day-step cal-nav" onClick={() => setMonth((m) => shiftMonth(m, 1))} disabled={month >= currentMonth} aria-label="next month" title="next month"><ArrowRightIcon class="day-arrow" /></button>
      </div>
      <div class="cal-weekdays" aria-hidden="true">{WEEKDAYS.map((name, i) => <span key={i}>{name}</span>)}</div>
      <div class="cal-grid">
        {cells.map((cell, i) => {
          if (!cell) return <span key={`pad-${i}`} class="cal-day cal-pad" aria-hidden="true" />;
          const number = Number(cell.slice(8));
          if (cell > today) return <span key={cell} class="cal-day cal-off" aria-label={`${cell}, upcoming`}>{number}</span>;
          const classes = ["cal-day", cell === day ? "cal-selected" : "", cell === today ? "cal-today" : "", completed.has(cell) ? "cal-completed" : ""].filter(Boolean).join(" ");
          return <Link key={cell} class={classes} to={cell === today ? { page: "leaderboards" } : { page: "leaderboards", date: cell }}
            onPointerEnter={() => preloadDate(cell)} onFocus={() => preloadDate(cell)}
            aria-label={`${cell}${cell === today ? ", today" : ""}${completed.has(cell) ? ", completed" : ""}`} aria-current={cell === day ? "date" : undefined}>
            {number}{completed.has(cell) && <span class="cal-dot" aria-hidden="true" />}
          </Link>;
        })}
      </div>
      <p class="daily-archive-note">{completed.size === 0 ? "Finish a daily pair to mark the day here." : `${completed.size} ${completed.size === 1 ? "day" : "days"} completed. Select a day to view its board; use play to replay that day's daily pair.`}</p>
    </div>
  </Section>;
  const pairCard = daily.status === "done" && daily.pair ? <>
    <Link class="daily-pair-title" to={{ page: "pair", from: daily.pair.from, to: daily.pair.to }}>{pairTitle(daily.pair.from, daily.pair.to)}</Link>
    <span class="daily-pair-sub">{day === today ? "today's daily pair" : `daily pair for ${label} · archive`}</span>
  </> : <span class="daily-pair-sub">{daily.status === "failed" ? "The daily pair for this day couldn't be loaded." : "Loading the daily pair…"}</span>;
  return <main class="content-page dash">
    <PageHead crumbs={[["play", { page: "play" }], ["leaderboards", { page: "leaderboards" }]]} title="leaderboards" meta="One daily pair for everyone, or any pair someone has finished. Each find mode has its own boards."
      actions={<div class="leaderboard-controls">
        <ModeSwitch value={view} onChange={setView} label="Leaderboard view" options={[["daily", "daily board"], ["pair", "any pair"]]} />
        <ModeSwitch value={rules} onChange={setRules} label="Find mode" options={RULES} />
      </div>} />
    <div class="dash-grid" hidden={view !== "daily"}>
      <div class="dash-col">
        <Section title={boardHeading(true, rules)} aside={dayNav}>
          <div class="panel">
            {day > today ? <p class="leaderboard-empty">That day hasn't happened yet.</p> : <>
              <div class="daily-pair-card">
                <div class="daily-pair-info">{pairCard}</div>
                {daily.status === "done" && daily.pair && <button type="button" class="settings-action daily-play" onClick={() => onPlayDaily(daily.pair!, rules)}>{playDailyLabel}</button>}
              </div>
              <LeaderboardBody board={dailyBoard(day, rules)} decimals={decimals} />
            </>}
          </div>
        </Section>
      </div>
      <div class="dash-col">{archive}</div>
    </div>
    <div class="dash-grid" hidden={view !== "pair"}>
      <div class="dash-col">
        <Section title={boardHeading(false, rules)} aside={pairView ? <Link to={{ page: "pair", from: pairView.from, to: pairView.to }}>pair page</Link> : undefined}>
          <div class="panel">
            <form class="lb-pair-picker" onSubmit={(e) => { e.preventDefault(); void showPair(); }}>
              <div class="lb-pair-picker-field">
                <span>from</span>
                <ArticleSearch label="pair board start article" placeholder="e.g. Albert Einstein" value={pairFrom}
                  onInput={(value) => { setPairFrom(value); setPairError(""); }}
                  onPick={(title) => { setPairFrom(title); setPairError(""); }}
                  onEnter={() => void showPair()} />
              </div>
              <span class="lb-pair-picker-arrow" aria-hidden="true"><ArrowRightIcon /></span>
              <div class="lb-pair-picker-field">
                <span>to</span>
                <ArticleSearch label="pair board target article" placeholder="e.g. Moon" value={pairTo}
                  onInput={(value) => { setPairTo(value); setPairError(""); }}
                  onPick={(title) => { setPairTo(title); setPairError(""); }}
                  onEnter={() => void showPair()} />
              </div>
              <button type="submit" class="settings-action" disabled={pairLookup === "loading"}>{pairLookup === "loading" ? "checking…" : "see leaderboard"}</button>
            </form>
            {pairError && <p class="pair-error" role="alert">{pairError}</p>}
            {pairView ? <div class="pair-board">
              <LeaderboardBody board={pairBoard(pairView.from, pairView.to, rules)} decimals={decimals} />
            </div> : <p class="leaderboard-empty">Choose two articles or a popular pair to see its board.</p>}
          </div>
        </Section>
      </div>
      <div class="dash-col">
        <Section title="popular pairs" aside={<span>At least two degrees apart</span>}>
          <div class="panel">
            {suggestions.status !== "done"
              ? <p class="leaderboard-empty">Looking up popular pairs…</p>
              : suggestions.pairs.length === 0
                ? <p class="leaderboard-empty">No popular pairs are available right now. Pick two articles instead.</p>
                : suggestions.pairs.map((pair) => {
                  const selected = pairView?.from === pair.from && pairView?.to === pair.to;
                  return <button type="button" class={`history-row${selected ? " selected" : ""}`} onClick={() => chooseSuggestion(pair)}>
                    <span><PairText from={pair.from} to={pair.to} /></span>
                    <PairFinishers from={pair.from} to={pair.to} rules={rules} />
                    <ArrowRightIcon class="row-arrow" />
                  </button>;
                })}
          </div>
        </Section>
        <Section title={`your pairs · ${rulesLabel(rules)}`} aside={played.length ? <span>best · finishes</span> : undefined}>
          <div class="panel">
            {played.length === 0 ? <p class="leaderboard-empty">Finish a run in {rulesLabel(rules)} mode and its pair shows up here, with a link to its board.</p> : played.map((entry) => <Link class="history-row" to={{ page: "pair", from: entry.from, to: entry.to }}><span><PairText from={entry.from} to={entry.to} /></span><span>{formatTime(entry.best, decimals)}s</span><span>{entry.count}×</span></Link>)}
          </div>
        </Section>
      </div>
    </div>
  </main>;
}
