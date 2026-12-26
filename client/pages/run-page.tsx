import { useEffect, useRef, useState } from "preact/hooks";
import { Link } from "../routing";
import { Section, PageHead, NotFoundPage, Leaderboard, RunMeta, pairTitle, PairText } from "../ui";
import { boardForRun, formatTime, outcomeLabel, plural, runBoardHeading, runRules, type Run, type Rules } from "../model";
import { cachedArticle, loadArticle } from "../wiki";
import { shortestPaths } from "../six-degrees";

export function RunPage({ run, loaded, legacyBroken, decimals, raceBusy, ensureLegacy, onReplay, onCopyResult, onCopyLink, onRace }: {
  run: Run | null; loaded: boolean; legacyBroken: boolean; decimals: number; raceBusy: boolean;
  ensureLegacy: (run: Run) => void; onReplay: (run: Run) => void; onCopyResult: (run: Run) => void;
  onCopyLink: (from: string, to: string) => void; onRace: (from: string, to: string, rules: Rules) => void;
}) {
  if (!run) return <NotFoundPage crumbs={[["play", { page: "play" }], ["account", { page: "profile" }], ["run", { page: "profile" }]]} title="run not found"
    meta={loaded ? "This run isn't in your history. Runs are only visible to the player who made them." : "Loading your runs…"}
    actions={<><Link class="button primary" to={{ page: "play" }}>back to play</Link><Link class="plain-button" to={{ page: "profile" }}>your account</Link></>} />;
  const from = run.steps[0]?.title ?? run.from, to = run.outcome === "finished" ? run.steps[run.steps.length - 1]?.title ?? run.to : run.to;
  const finished = run.outcome === "finished";
  const clicks = run.steps.length - 1;
  const slowest = Math.max(0, ...run.steps.map((step, i) => (i ? step.at - run.steps[i - 1].at : 0)));
  const startedAt = new Date(run.startedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return <main class="content-page dash">
    <PageHead crumbs={[["play", { page: "play" }], ["account", { page: "profile" }], ["run", { page: "run", id: run.id }]]} title={pairTitle(from, to)}
      meta={<><span>{startedAt}</span><RunMeta run={run} decimals={decimals} legacyBroken={legacyBroken} /></>}
      actions={<>
        <button type="button" class="button primary" onClick={() => onCopyResult(run)}>copy result</button>
        <button type="button" class="plain-button" onClick={() => onReplay(run)}>replay</button>
        <button type="button" class="plain-button" onClick={() => onCopyLink(from, to)}>copy pair link</button>
        <Link class="plain-button" to={{ page: "pair", from, to }}>pair page</Link>
        <Link class="plain-button" to={{ page: "result", id: run.id }}>result page</Link>
        <button type="button" class="plain-button" disabled={raceBusy} onClick={() => onRace(from, to, runRules(run))}>race a friend</button>
        {run.daily && <Link class="plain-button" to={{ page: "leaderboards", date: run.daily }}>daily board</Link>}
      </>} />
    <dl class="panel stat-grid stat-strip">
      <div class="stat-hero"><dt>{finished ? "time" : "result"}</dt><dd>{finished ? `${formatTime(run.timeMs, decimals)}s` : outcomeLabel(run.outcome)}</dd></div>
      <div><dt>clicks</dt><dd>{clicks}</dd></div>
      <div><dt>avg per click</dt><dd>{clicks ? `${formatTime(run.timeMs / clicks, decimals)}s` : "—"}</dd></div>
      <div><dt>slowest click</dt><dd>{clicks ? `${formatTime(slowest, decimals)}s` : "—"}</dd></div>
    </dl>
    <div class="dash-grid">
      <div class="dash-col">
        <Section title="route">
          <ol class="panel step-list">{run.steps.map((step, i) => <li class={`${i === 0 ? "step-start" : ""}${finished && i === run.steps.length - 1 ? " step-end" : ""}`}>
            <span class="step-n">{i === 0 ? "start" : i}</span>
            <span class="step-title">{step.title}</span>
            <span class="step-split">{i === 0 ? "" : `+${formatTime(step.at - run.steps[i - 1].at, decimals)}s`}</span>
            <span class="step-at">{i === 0 ? "" : `${formatTime(step.at, decimals)}s`}</span>
          </li>)}</ol>
        </Section>
      </div>
      <div class="dash-col">
        {finished ? <Leaderboard panel board={boardForRun(run)} heading={runBoardHeading(run)} decimals={decimals} /> : <Section title="board"><div class="panel"><p class="leaderboard-empty">Only finished runs go on the leaderboard.</p></div></Section>}
      </div>
    </div>
    {finished && <Section title="vs. the shortest route"><div class="panel"><RouteGraph key={"RouteGraph-" + run.id} result={run} legacyBroken={legacyBroken} ensureLegacy={ensureLegacy} /></div></Section>}
  </main>;
}

type RouteEdge = { from: string; to: string; kind: "yours" | "shortcut" | "optimal"; saves?: number; fromIndex?: number; toIndex?: number };

export function RouteGraph({ result, legacyBroken, ensureLegacy }: { result: Run; legacyBroken: boolean; ensureLegacy: (run: Run) => void }) {
  const [status, setStatus] = useState<"idle" | "loading" | "failed" | "done">("idle");
  const [optimal, setOptimal] = useState<string[] | null>(null);
  const [optimalTotal, setOptimalTotal] = useState(0);
  const [shortcuts, setShortcuts] = useState<RouteEdge[]>([]);
  const [selected, setSelected] = useState<RouteEdge | null>(null);
  const [inspectorState, setInspectorState] = useState<"idle" | "loading" | "done" | "failed">("idle");
  const [linkMissing, setLinkMissing] = useState(false);
  const inspectorBodyRef = useRef<HTMLDivElement>(null);
  const inspectorScrollRef = useRef<HTMLDivElement>(null);
  const yourTitles = result.steps.map((step) => step.title);
  const yourClicks = yourTitles.length - 1;

  async function lookup() {
    setStatus("loading");
    try {
      const paths = await shortestPaths(yourTitles[0], yourTitles[yourTitles.length - 1]);
      setOptimal(paths[0] ?? null);
      setOptimalTotal(paths.length);
      setStatus("done");
      try {
        const found: RouteEdge[] = [];
        for (let i = 0; i < yourTitles.length - 1; i++) {
          const article = cachedArticle(yourTitles[i]) ?? await loadArticle(yourTitles[i]);
          for (let j = i + 2; j < yourTitles.length; j++) {
            if (article.links.includes(yourTitles[j])) found.push({ from: yourTitles[i], to: yourTitles[j], kind: "shortcut", saves: j - i - 1, fromIndex: i, toIndex: j });
          }
        }
        setShortcuts(found);
      } catch { /* shortcuts are best-effort on top of the optimal path */ }
    } catch { setStatus("failed"); }
  }

  useEffect(() => { ensureLegacy(result); }, [result.id]);
  useEffect(() => {
    if (!selected) { setInspectorState("idle"); return; }
    let active = true;
    setInspectorState("loading");
    setLinkMissing(false);
    void (async () => {
      try {
        const article = cachedArticle(selected.from) ?? await loadArticle(selected.from);
        if (!active || !inspectorBodyRef.current) return;
        inspectorBodyRef.current.innerHTML = article.html;
        const link = inspectorBodyRef.current.querySelector<HTMLElement>(`a[data-article="${CSS.escape(selected.to)}"]`);
        if (link) {
          link.dataset.target = "true";
          const scroller = inspectorScrollRef.current;
          if (scroller) scroller.scrollTo({ top: Math.max(0, link.offsetTop - scroller.clientHeight / 2), behavior: "smooth" });
        } else setLinkMissing(true);
        setInspectorState("done");
      } catch { if (active) setInspectorState("failed"); }
    })();
    return () => { active = false; };
  }, [selected]);

  if (status === "idle" || status === "loading" || status === "failed") return <div class="route-lookup"><button class="plain-button" disabled={status === "loading"} onClick={() => void lookup()}>{status === "loading" ? "Finding shortest routes…" : status === "failed" ? "try again" : "compare with the shortest route"}</button>{status === "failed" && <span>Six Degrees of Wikipedia didn't answer.</span>}</div>;

  const cols = Math.max(yourTitles.length, optimal?.length ?? 0, 1);
  const xFor = (index: number) => ((index + 0.5) / cols) * 1000;
  const yYour = 78, yOpt = 172;
  const optClicks = optimal ? optimal.length - 1 : 0;
  const diff = yourClicks - optClicks;
  const shared = new Set(yourTitles.filter((title) => optimal?.includes(title)));
  const optimalTitles = optimal ?? [];
  const renderEdge = (edge: RouteEdge, path: string, key: string) => {
    const isSelected = selected?.from === edge.from && selected?.to === edge.to && selected?.kind === edge.kind;
    return <g key={key} class="route-edge" onClick={() => setSelected(edge)}>
      <title>{edge.from} → {edge.to}</title>
      <path d={path} fill="none" vectorEffect="non-scaling-stroke" class={`route-edge-visible${isSelected ? " selected" : ""}`} style={{ stroke: edge.kind === "yours" ? "var(--text)" : "var(--main)", strokeWidth: isSelected ? 4 : 2.5, strokeDasharray: edge.kind === "shortcut" ? "7 6" : undefined, opacity: edge.kind === "yours" ? .8 : 1 }} />
      <path d={path} fill="none" vectorEffect="non-scaling-stroke" class="route-edge-hit" style={{ stroke: "transparent", strokeWidth: 16 }} />
    </g>;
  };
  return <section class="route-graph-wrap" aria-label="Your route compared with the shortest route">
    <p class="route-summary">The optimal route was <strong>{optClicks} {optClicks === 1 ? "click" : "clicks"}</strong> · you took {yourClicks} {yourClicks === 1 ? "click" : "clicks"}{diff > 0 ? ` · ${diff} extra` : diff < 0 ? " · you beat the known best" : " · you matched the optimal route"}{shortcuts.length ? ` · ${plural(shortcuts.length, "shortcut")} missed` : ""}{legacyBroken ? " · this route no longer exists" : ""}</p>
    <div class={`route-scroll${selected ? " has-selection" : ""}`}>
      <div class="route-canvas" style={{ width: `${Math.max(100, cols * 15)}%` }}>
        <svg viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden="true">
          {yourTitles.slice(0, -1).map((from, i) => renderEdge({ from, to: yourTitles[i + 1], kind: "yours" }, `M ${xFor(i)} ${yYour} L ${xFor(i + 1)} ${yYour}`, `yours-${i}`))}
          {optimalTitles.slice(0, -1).map((from, i) => renderEdge({ from, to: optimalTitles[i + 1], kind: "optimal" }, `M ${xFor(i)} ${yOpt} L ${xFor(i + 1)} ${yOpt}`, `optimal-${i}`))}
          {shortcuts.map((edge) => renderEdge(edge, `M ${xFor(edge.fromIndex ?? 0)} ${yYour} Q ${(xFor(edge.fromIndex ?? 0) + xFor(edge.toIndex ?? 0)) / 2} ${yYour - 56} ${xFor(edge.toIndex ?? 0)} ${yYour}`, `shortcut-${edge.fromIndex}-${edge.toIndex}`))}
        </svg>
        <span class="route-lane-label" style={{ top: "8px" }}>your route</span>
        <span class="route-lane-label" style={{ top: `${yOpt - 34}px` }}>optimal route</span>
        {yourTitles.map((title, i) => <span key={`yn-${i}`} class={`route-node${shared.has(title) ? " shared" : ""}`} style={{ left: `${((i + 0.5) / cols) * 100}%`, top: `${yYour}px` }} title={title}>{title}</span>)}
        {(optimal ?? []).map((title, i) => <span key={`on-${i}`} class={`route-node${shared.has(title) ? " shared" : ""}`} style={{ left: `${((i + 0.5) / cols) * 100}%`, top: `${yOpt}px` }} title={title}>{title}</span>)}
      </div>
    </div>
    <div class="route-legend"><span><i class="sw-yours" />your route</span><span><i class="sw-optimal" />optimal route</span>{shortcuts.length > 0 && <span><i class="sw-shortcut" />shortcut you missed</span>}<span>Click any line to see its link.</span></div>
    {selected ? <div class="route-inspector">
      <div class="route-inspector-head"><span><PairText from={selected.from} to={selected.to} />{selected.kind === "shortcut" ? ` · shortcut${selected.saves ? `, saves ${plural(selected.saves, "click")}` : ""}` : selected.kind === "optimal" ? " · optimal route" : " · your step"}{linkMissing ? " · link no longer on this page" : ""}</span><button class="plain-button" onClick={() => setSelected(null)}>close</button></div>
      <div class="route-inspector-body" ref={inspectorScrollRef} onClickCapture={(event) => event.preventDefault()}>
        {inspectorState === "loading" && <p class="route-inspector-loading">Opening {selected.from}…</p>}
        {inspectorState === "failed" && <p class="route-inspector-loading">Couldn't open {selected.from}.</p>}
        <div class="wiki-page route-inspector-page"><div class="wiki-body" ref={inspectorBodyRef} /></div>
      </div>
    </div> : null}
    <p class="route-foot">{optimalTotal.toLocaleString()} {optimalTotal === 1 ? "shortest route" : "shortest routes"} known · <a href={`https://www.sixdegreesofwikipedia.com/?source=${encodeURIComponent(yourTitles[0])}&target=${encodeURIComponent(yourTitles[yourTitles.length - 1])}`} target="_blank" rel="noreferrer">see them all on Six Degrees of Wikipedia</a></p>
  </section>;
}
