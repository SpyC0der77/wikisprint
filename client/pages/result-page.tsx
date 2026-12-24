import { Link } from "../routing";
import { PageHead, Leaderboard } from "../ui";
import { boardForRun, dayKey, runEnds, runRules, type Run, type Rules } from "../model";
import { ResultCard } from "../result-card";
import { RouteGraph } from "./run-page";

/** The post-run page: result info and actions, with no pair selector. */
export function ResultPage({ id, run, loaded, legacyBroken, decimals, optimalRoute, streak, loading, raceBusy, ensureLegacy, onReplay, onCopyResult, onCopyLink, onRace }: {
  id: string; run: Run | null; loaded: boolean; legacyBroken: boolean; decimals: number; optimalRoute: boolean;
  streak: number; loading: boolean; raceBusy: boolean;
  ensureLegacy: (run: Run) => void; onReplay: (run: Run) => void; onCopyResult: (run: Run) => void;
  onCopyLink: (from: string, to: string) => void; onRace: (from: string, to: string, rules: Rules) => void;
}) {
  if (!run) return <main class="content-page result-page">
    <PageHead crumbs={[["play", { page: "play" }], ["result", { page: "result", id }]]} title="result not found"
      meta={loaded ? "This result isn't saved on this device." : "Loading your runs…"} />
  </main>;
  const { from, to } = runEnds(run);
  const finished = run.outcome === "finished";
  return <main class="content-page result-page">
    <ResultCard key={"ResultCard-" + run.id} run={run} decimals={decimals} onCopy={() => onCopyResult(run)} />
    <div class="result-actions">
      <button type="button" class="plain-button" disabled={loading} onClick={() => onReplay(run)}>Replay</button>
      <button type="button" class="plain-button" onClick={() => onCopyLink(from, to)}>Copy link</button>
      <Link class="plain-button" to={{ page: "pair", from, to }}>Pair page</Link>
      <Link class="plain-button" to={{ page: "run", id: run.id }}>Run page</Link>
      <button type="button" class="plain-button" disabled={raceBusy} onClick={() => onRace(from, to, runRules(run))}>Race a friend</button>
    </div>
    {run.daily && <p class="daily-line">{run.daily === dayKey() ? "daily pair" : `daily pair · ${run.daily}`}{streak ? ` · ${streak}-day streak` : ""}</p>}
    {optimalRoute && <RouteGraph key={"RouteGraph-" + run.id} result={run} legacyBroken={legacyBroken} ensureLegacy={ensureLegacy} />}
    {finished && <Leaderboard board={boardForRun(run)} heading={run.daily ? "daily leaderboard" : "pair leaderboard"} decimals={decimals} />}
  </main>;
}
