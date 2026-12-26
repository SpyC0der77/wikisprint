import { useEffect, useState } from "preact/hooks";
import { Section, PageHead, Leaderboard, ModeSwitch, RunRow, pairTitle, ArrowRightIcon } from "../ui";
import { description } from "../pairs";
import { loadArticle, cleanTitle, type Article } from "../wiki";
import { shortestPaths } from "../six-degrees";
import { boardHeading, dailyBoard, dayKey, formatTime, pairBoard, plural, rulesLabel, runRules, type DailyPair, type Rules, type Run } from "../model";

export function PairPage({ from, to, runs, decimals, dailyPair, legacyRuns, rules, onRules, onStart, onRace, onCopy }: { from: string; to: string; runs: Run[]; decimals: number; dailyPair: DailyPair | null; legacyRuns: Set<string>; rules: Rules; onRules: (rules: Rules) => void; onStart: (from: string, to: string) => void; onRace: (from: string, to: string) => void; onCopy: (from: string, to: string) => void }) {
  const [ends, setEnds] = useState<{ from: Article; to: Article } | null>(null);
  const [error, setError] = useState("");
  const [desc, setDesc] = useState({ from: "", to: "" });
  const [route, setRoute] = useState<{ status: "idle" | "loading" | "failed" | "done"; paths: string[][] }>({ status: "idle", paths: [] });
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [first, last] = await Promise.all([loadArticle(from), loadArticle(to)]);
        if (!active) return;
        if (first.title === last.title) throw new Error("Choose two different articles.");
        setEnds({ from: first, to: last });
        const [a, b] = await Promise.all([description(first.title), description(last.title)]);
        if (active) setDesc({ from: a, to: b });
      } catch (err) { if (active) setError(err instanceof Error ? err.message : "Couldn't open that pair."); }
    })();
    return () => { active = false; };
  }, [from, to]);

  const F = ends?.from.title ?? from, T = ends?.to.title ?? to;
  const mine = runs.filter((run) => runRules(run) === rules && (run.steps[0]?.title ?? run.from) === F && (run.outcome === "finished" ? run.steps[run.steps.length - 1]?.title === T : run.to === T || cleanTitle(run.to) === cleanTitle(T)));
  const finished = mine.filter((run) => run.outcome === "finished");
  const times = finished.map((run) => run.timeMs).sort((a, b) => a - b);
  const best = finished.length ? finished.reduce((a, b) => (b.timeMs < a.timeMs ? b : a)) : null;
  const isDaily = !!dailyPair && dailyPair.date === dayKey() && dailyPair.from === F && dailyPair.to === T;
  const wiki = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
  const loadingValue = <span class="fact-loading">…</span>;

  async function findRoute() {
    setRoute({ status: "loading", paths: [] });
    try { setRoute({ status: "done", paths: await shortestPaths(F, T) }); }
    catch { setRoute({ status: "failed", paths: [] }); }
  }

  return <main class="content-page dash">
    <PageHead crumbs={[["play", { page: "play" }], ["pair", { page: "pair", from: F, to: T }]]} title={pairTitle(F, T)}
      meta={isDaily ? <span class="chip">today's daily pair</span> : undefined}
      actions={error ? undefined : <><button class="button primary start-button" disabled={!ends} onClick={() => onStart(F, T)}>start <ArrowRightIcon /></button><button class="plain-button" onClick={() => onCopy(F, T)}>copy pair link</button><button class="plain-button" disabled={!ends} onClick={() => onRace(F, T)}>race a friend</button><ModeSwitch value={rules} onChange={onRules} label="Find mode" /></>} />
    {error ? <div class="panel"><p class="pair-error">{error}</p></div> : <div class="dash-grid">
      <div class="dash-col">
        {isDaily && dailyPair && <Leaderboard panel board={dailyBoard(dailyPair.date, rules)} heading={boardHeading(true, rules)} decimals={decimals} />}
        <Leaderboard panel board={pairBoard(F, T, rules)} heading={boardHeading(false, rules)} decimals={decimals} />
        <Section title={`your runs · ${rulesLabel(rules)}`} aside={mine.length ? <span>{plural(mine.length, "attempt")}</span> : undefined}>
          <div class="panel">
            {mine.length === 0 ? <p class="leaderboard-empty">You haven't played this pair in {rulesLabel(rules)} mode yet.</p> : <>
              <dl class="stat-grid stat-grid-tight">
                <div class="stat-hero"><dt>best</dt><dd>{best ? `${formatTime(best.timeMs, decimals)}s` : "—"}{best && legacyRuns.has(best.id) ? <small> legacy</small> : null}</dd></div>
                <div><dt>median</dt><dd>{times.length ? `${formatTime(times[Math.floor(times.length / 2)], decimals)}s` : "—"}</dd></div>
                <div><dt>fewest clicks</dt><dd>{finished.length ? Math.min(...finished.map((run) => run.steps.length - 1)) : "—"}</dd></div>
                <div><dt>reached</dt><dd>{finished.length}/{mine.length}</dd></div>
              </dl>
              <div class="panel-rows">{mine.map((run) => <RunRow run={run} decimals={decimals} label={`${new Date(run.startedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · ${run.mode} · ${rulesLabel(runRules(run))}`} badge={best?.id === run.id && mine.length > 1 ? <span class={`pb-badge${legacyRuns.has(run.id) ? " legacy" : ""}`}>{legacyRuns.has(run.id) ? "legacy" : "PB"}</span> : undefined} />)}</div>
            </>}
          </div>
        </Section>
      </div>
      <div class="dash-col">
        <Section title="the articles">
          <div class="panel article-ends">
            <div><span class="end-label">start</span><a href={wiki(F)} target="_blank" rel="noreferrer">{F}</a><p>{desc.from || " "}</p></div>
            <div><span class="end-label">target</span><a class="end-target" href={wiki(T)} target="_blank" rel="noreferrer">{T}</a><p>{desc.to || " "}</p></div>
          </div>
        </Section>
        <Section title="pair facts">
          <dl class="panel fact-list">
            <div><dt>links on the start page</dt><dd>{ends ? ends.from.links.length.toLocaleString() : loadingValue}</dd></div>
            <div><dt>links on the target page</dt><dd>{ends ? ends.to.links.length.toLocaleString() : loadingValue}</dd></div>
            <div><dt>start links straight to target</dt><dd>{ends ? (ends.from.links.includes(T) ? "yes" : "no") : loadingValue}</dd></div>
            <div><dt>target links back</dt><dd>{ends ? (ends.to.links.includes(F) ? "yes" : "no") : loadingValue}</dd></div>
          </dl>
        </Section>
        <Section title="shortest route">
          <div class="panel">
            {route.status === "done" && route.paths[0] ? <>
              <p class="route-count"><strong>{plural(route.paths[0].length - 1, "click")}</strong><span>{plural(route.paths.length, "route")} this short</span></p>
              <ol class="step-list step-list-compact">{route.paths[0].map((title, i) => <li class={i === route.paths[0].length - 1 ? "step-end" : i === 0 ? "step-start" : ""}><span class="step-n">{i === 0 ? "start" : i}</span><span class="step-title">{title}</span></li>)}</ol>
              <a class="panel-link" href={`https://www.sixdegreesofwikipedia.com/?source=${encodeURIComponent(F)}&target=${encodeURIComponent(T)}`} target="_blank" rel="noreferrer">see every route on Six Degrees of Wikipedia</a>
            </> : route.status === "done" ? <p class="leaderboard-empty">No route found.</p> : <>
              <p class="leaderboard-empty">{route.status === "failed" ? "Six Degrees of Wikipedia didn't answer." : "Look up the fewest clicks this pair can be done in. Spoilers."}</p>
              <button class="settings-action" disabled={route.status === "loading" || !ends} onClick={() => void findRoute()}>{route.status === "loading" ? "finding…" : route.status === "failed" ? "try again" : "find the shortest route"}</button>
            </>}
          </div>
        </Section>
      </div>
    </div>}
  </main>;
}
