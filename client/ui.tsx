// Shared page furniture: headings, sections, leaderboards and run rows.
import type { ComponentChildren } from "preact";
import { api, useQuery } from "./api";
import { Link, type Route } from "./routing";
import { RULES, formatTime, plural, type Rules, type Run } from "./model";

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

export const pairTitle = (from: string, to: string) => <>{from} <span class="title-arrow" aria-hidden="true">→</span><span class="sr-only"> to </span> <em>{to}</em></>;

export function ModeSwitch({ value, onChange, label = "Mode" }: { value: Rules; onChange: (rules: Rules) => void; label?: string }) {
  return <div class="mode-switch" role="group" aria-label={label}>{RULES.map(([rules, name]) => <button type="button" aria-pressed={value === rules} onClick={() => onChange(rules)}>{name}</button>)}</div>;
}

export function LeaderboardBody({ board, decimals }: { board: string; decimals: number }) {
  const data = useQuery(api.game.leaderboard, { board });
  if (!data) return <p class="leaderboard-empty">Loading…</p>;
  return <>
    {data.entries.length === 0 ? <p class="leaderboard-empty">No finishers yet. Be the first on this board.</p> : <ol class="lb-table">{data.entries.map((entry, i) => <li class={entry.mine ? "lb-mine" : ""}><span class="lb-rank">{i + 1}</span><span class="lb-name">{entry.profileKey ? <Link to={{ page: "player", id: entry.profileKey }}>{entry.name}</Link> : entry.name}</span><span class="lb-time">{formatTime(entry.timeMs, decimals)}s</span><span class="lb-clicks">{plural(entry.clicks, "click")}</span></li>)}</ol>}
    {data.mine ? <p class="leaderboard-mine">you're #{data.mine.rank} of {data.mine.total}{data.mine.total > 1 ? ` · faster than ${data.mine.beatenPct}% of finishers` : ""} · {formatTime(data.mine.timeMs, decimals)}s</p> : data.total > 0 ? <p class="leaderboard-note">{plural(data.total, "finisher")} so far. Finish to join the board.</p> : null}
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
