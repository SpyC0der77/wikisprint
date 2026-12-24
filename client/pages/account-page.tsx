import { useState } from "preact/hooks";
import { SignInWithGoogle } from "../auth";
import { useAuthActions } from "@convex-dev/auth/react";
import { Link } from "../routing";
import { Section, PageHead, Leaderboard, RunRow, PairText } from "../ui";
import { dailyBoard, dayKey, formatTime, plural, rulesLabel, runRules, type Rules, type Run, type Stats } from "../model";

export function AccountPage({ rules, signedIn, name, stats, runs, legacyRuns, decimals, onClear }: { rules: Rules; signedIn: boolean; name?: string | null; stats: Stats; runs: Run[]; legacyRuns: Set<string>; decimals: number; onClear: () => void }) {
  const { signOut } = useAuthActions();
  const [shown, setShown] = useState(30);
  const time = (ms: number | null) => (ms === null ? "—" : `${formatTime(ms, decimals)}s`);
  return <main class="content-page dash">
    <PageHead crumbs={[["play", { page: "play" }], ["account", { page: "profile" }]]} title={signedIn ? (name || "your account") : "your account"}
      meta={signedIn ? "Your runs and settings sync across devices." : "Playing as a guest in this browser. Sign in to keep your history and sync across devices."}
      actions={signedIn ? <button class="button" onClick={() => void signOut()}>Sign out</button> : <SignInWithGoogle class="button primary" />} />
    <Section title="overview" aside={<span>sprint {stats.sprint.total} runs · {stats.sprint.percent}% reached · zen {stats.zen.total} runs · {stats.zen.percent}% reached</span>}>
      <dl class="panel stat-grid stat-grid-4">
        <div class="stat-hero"><dt>best time</dt><dd>{time(stats.bestTime)}{stats.bestTimeId && legacyRuns.has(stats.bestTimeId) ? <small> legacy</small> : null}</dd></div>
        <div><dt>runs</dt><dd>{stats.total}</dd></div>
        <div><dt>reached target</dt><dd>{stats.wins}</dd></div>
        <div><dt>win rate</dt><dd>{stats.winRate}%</dd></div>
        <div><dt>recent median</dt><dd>{time(stats.recentMedian)}</dd></div>
        <div><dt>fewest clicks</dt><dd>{stats.bestClicks ?? "—"}</dd></div>
        <div><dt>daily streak</dt><dd>{stats.streak}</dd></div>
        <div><dt>best streak</dt><dd>{stats.best}</dd></div>
      </dl>
    </Section>
    <div class="dash-grid">
      <div class="dash-col">
        <Section title="recent runs" aside={runs.length ? <span>{plural(runs.length, "run")}</span> : undefined}>
          <div class="panel">
            {runs.length === 0 ? <p class="leaderboard-empty">No runs yet. <Link to={{ page: "play" }}>Play one</Link>.</p> : <>
              {runs.slice(0, shown).map((run) => <RunRow run={run} decimals={decimals} label={<><PairText from={run.from} to={run.to} />{runRules(run) !== "classic" ? ` · ${rulesLabel(runRules(run))}` : ""}</>} badge={run.outcome === "finished" && stats.bestByPair.get(`${runRules(run)}:${run.from}→${run.to}`) === run.timeMs ? <span class={`pb-badge${legacyRuns.has(run.id) ? " legacy" : ""}`} title={legacyRuns.has(run.id) ? "This route no longer exists on Wikipedia" : undefined}>{legacyRuns.has(run.id) ? "legacy" : "PB"}</span> : undefined} />)}
              {runs.length > shown && <button class="plain-button panel-more" onClick={() => setShown((n) => n + 30)}>Show {Math.min(30, runs.length - shown)} more</button>}
            </>}
          </div>
        </Section>
        {runs.length > 0 && <button class="plain-button danger" onClick={() => { if (window.confirm("Delete every run? This cannot be undone.")) onClear(); }}>Clear run history</button>}
      </div>
      <div class="dash-col">
        <Leaderboard panel board={dailyBoard(dayKey(), rules)} heading={`today's daily · ${rulesLabel(rules)}`} decimals={decimals} aside={<Link to={{ page: "leaderboards" }}>All leaderboards</Link>} />
      </div>
    </div>
  </main>;
}
