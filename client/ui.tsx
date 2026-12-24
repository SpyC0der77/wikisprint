// Shared page furniture: headings, sections, leaderboards and run rows.
import { createContext, type ComponentChildren } from "preact";
import { useContext, useRef } from "preact/hooks";
import { api, useQuery } from "./api";
import { Link, type Route } from "./routing";
import { RULES, formatTime, plural, type Rules, type Run } from "./model";
import type { FunctionReturnType } from "convex/server";

type LeaderboardData = FunctionReturnType<typeof api.game.leaderboard>;

export function ArrowRightIcon({ class: className }: { class?: string }) {
  return <svg class={className ? `arrow-icon ${className}` : "arrow-icon"} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></svg>;
}

export function PairText({ from, to }: { from: string; to: string }) {
  return <>{from}<ArrowRightIcon class="inline-arrow" /><span class="sr-only"> to </span>{to}</>;
}

export function Section({ title, aside, children }: { title: string; aside?: ComponentChildren; children?: ComponentChildren }) {
  return <section class="section">
    <div class="section-head"><h2>{title}</h2>{aside && <div class="section-aside">{aside}</div>}</div>
    {children}
  </section>;
}

export function PageHead({ crumbs, title, meta, actions }: { crumbs: [string, Route][]; title: ComponentChildren; meta?: ComponentChildren; actions?: ComponentChildren }) {
  return <header class="page-head">
    <nav class="crumbs" aria-label="Breadcrumb">{crumbs.map(([label, to], i) => <>{i > 0 && <span aria-hidden="true">/</span>}<Link to={to}>{label}</Link></>)}</nav>
    <h1>{title}</h1>
    {meta && <p class="page-meta">{meta}</p>}
    {actions && <div class="page-actions">{actions}</div>}
  </header>;
}

export const pairTitle = (from: string, to: string) => <>{from}<ArrowRightIcon class="title-arrow" /><span class="sr-only"> to </span><em>{to}</em></>;

export function ModeSwitch({ value, onChange, label = "Mode" }: { value: Rules; onChange: (rules: Rules) => void; label?: string }) {
  const index = Math.max(0, RULES.findIndex(([rules]) => rules === value));
  return <div class="mode-switch" role="group" aria-label={label} style={{ "--mode-index": index }}>
    <span class="mode-switch-thumb" aria-hidden="true" />
    {RULES.map(([rules, name]) => <button type="button" aria-pressed={value === rules} onClick={() => onChange(rules)}>{name}</button>)}
  </div>;
}

/** The badge (if any) for the viewer's best run on a given board. Provided by the app shell. */
export const BoardBadgeContext = createContext<(board: string) => ComponentChildren>(() => null);

export function LeaderboardBody({ board, decimals }: { board: string; decimals: number }) {
  const data = useQuery(api.game.leaderboard, { board });
  const cached = useRef(new Map<string, LeaderboardData>());
  if (data) cached.current.set(board, data);
  const shown = data ?? cached.current.get(board);
  const badge = useContext(BoardBadgeContext)(board);
  if (!shown) return <p class="leaderboard-empty">Loading…</p>;
  const mineListed = shown.entries.some((entry) => entry.mine);
  return <>
    {shown.entries.length === 0 ? <p class="leaderboard-empty">No finishers yet. Be the first on this board.</p> : <ol class="lb-table">{shown.entries.map((entry, i) => <li class={entry.mine ? "lb-mine" : ""}><span class="lb-rank">{i + 1}</span><span class="lb-name">{entry.profileKey ? <Link to={{ page: "player", id: entry.profileKey }}>{entry.name}</Link> : entry.name}</span><span class="lb-time">{formatTime(entry.timeMs, decimals)}s{entry.mine && badge}</span><span class="lb-clicks">{plural(entry.clicks, "click")}</span></li>)}</ol>}
    {shown.mine ? <p class="leaderboard-mine">you're #{shown.mine.rank} of {shown.mine.total}{shown.mine.total > 1 ? ` · faster than ${shown.mine.beatenPct}% of finishers` : ""} · {formatTime(shown.mine.timeMs, decimals)}s{!mineListed && badge}</p> : shown.total > 0 ? <p class="leaderboard-note">{plural(shown.total, "finisher")} so far. Finish to join the board.</p> : null}
  </>;
}

export function Leaderboard({ board, heading, decimals = 1, panel = false, aside }: { board: string; heading: string; decimals?: number; panel?: boolean; aside?: ComponentChildren }) {
  if (panel) return <Section title={heading} aside={aside}><div class="panel"><LeaderboardBody board={board} decimals={decimals} /></div></Section>;
  return <section class="leaderboard" aria-label={heading}><h3>{heading}</h3><LeaderboardBody board={board} decimals={decimals} /></section>;
}

export function RunRow({ run, label, decimals, badge }: { run: Run; label: ComponentChildren; decimals: number; badge?: ComponentChildren }) {
  return <Link class="history-row" to={{ page: "run", id: run.id }}>
    <span>{label}</span>
    <span>{run.outcome === "finished" ? `${formatTime(run.timeMs, decimals)}s` : run.outcome}{badge}</span>
    <span>{plural(run.steps.length - 1, "click")}</span>
  </Link>;
}
