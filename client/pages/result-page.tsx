import { Link } from "../routing";
import { PageHead, NotFoundPage, RunMeta, Leaderboard, Section, pairTitle } from "../ui";
import { boardForRun, runBoardHeading, runEnds, runRules, type Run, type Rules } from "../model";
import { RouteGraph } from "./run-page";

/** The post-run page: result info and actions, with no pair selector. */
export function ResultPage({ id, run, loaded, legacyBroken, decimals, optimalRoute, loading, raceBusy, ensureLegacy, onReplay, onCopyResult, onCopyLink, onRace }: {
  id: string; run: Run | null; loaded: boolean; legacyBroken: boolean; decimals: number; optimalRoute: boolean;
  loading: boolean; raceBusy: boolean;
  ensureLegacy: (run: Run) => void; onReplay: (run: Run) => void; onCopyResult: (run: Run) => void;
  onCopyLink: (from: string, to: string) => void; onRace: (from: string, to: string, rules: Rules) => void;
}) {
  if (!run) return <NotFoundPage crumbs={[["play", { page: "play" }], ["result", { page: "result", id }]]} title="result not found"
    meta={loaded ? "This result isn't saved in your history." : "Loading your runs…"} />;
  const { from, to } = runEnds(run);
  const finished = run.outcome === "finished";
  const startedAt = new Date(run.startedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return <main class="content-page result-page">
    <PageHead crumbs={[["play", { page: "play" }], ["result", { page: "result", id }]]} title={pairTitle(from, to)}
      meta={<><span>{startedAt}</span><RunMeta run={run} decimals={decimals} legacyBroken={legacyBroken} /></>}
      actions={<>
        <button type="button" class="button primary" onClick={() => onCopyResult(run)}>copy result</button>
        <button type="button" class="plain-button" disabled={loading} onClick={() => onReplay(run)}>replay</button>
        <button type="button" class="plain-button" onClick={() => onCopyLink(from, to)}>copy pair link</button>
        <Link class="plain-button" to={{ page: "pair", from, to }}>pair page</Link>
        <Link class="plain-button" to={{ page: "run", id: run.id }}>run page</Link>
        <button type="button" class="plain-button" disabled={raceBusy} onClick={() => onRace(from, to, runRules(run))}>race a friend</button>
        {run.daily && <Link class="plain-button" to={{ page: "leaderboards", date: run.daily }}>daily board</Link>}
      </>} />
    {optimalRoute && <Section title="vs. the shortest route"><div class="panel"><RouteGraph key={"RouteGraph-" + run.id} result={run} legacyBroken={legacyBroken} ensureLegacy={ensureLegacy} /></div></Section>}
    {finished && <Leaderboard panel board={boardForRun(run)} heading={runBoardHeading(run)} decimals={decimals} />}
  </main>;
}
