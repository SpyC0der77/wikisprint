import { useEffect, useId, useRef, useState } from "preact/hooks";
import { Link } from "../routing";
import { PageHead, Leaderboard } from "../ui";
import { boardForRun, dayKey, runEnds, runRules, type Run, type Rules } from "../model";
import { ResultCard } from "../result-card";
import { RouteGraph } from "./run-page";
import type { RankingStatus } from "../sync";

const rankingBadges = {
  checking: { label: "Checking route", message: "We’re checking your route against Wikipedia.", tone: "neutral" },
  pending: { label: "Verification pending", message: "Wikipedia was unavailable. We’ll retry automatically.", tone: "neutral" },
  queued: { label: "Verified · awaiting sync", message: "Your route passed verification. The score is waiting to sync with the leaderboard.", tone: "neutral" },
  ranked: { label: "Ranked", message: "Your score was posted to the leaderboard.", tone: "verified" },
  verified: { label: "Verified", message: "Your route passed verification. The leaderboard keeps your existing best time.", tone: "verified" },
  unranked: { label: "Unranked", message: "Your run is in your history.", tone: "warning" },
  "posting-failed": { label: "Posting unconfirmed", message: "Leaderboard placement could not be confirmed.", tone: "warning" },
  unknown: { label: "Status unavailable", message: "Leaderboard status is unavailable for this run.", tone: "neutral" },
  legacy: { label: "Unranked", message: "This route no longer verifies.", tone: "warning" },
} satisfies Record<RankingStatus["status"] | "legacy", { label: string; message: string; tone: string }>;

function VerificationBadge({ ranking, legacyBroken }: { ranking: RankingStatus; legacyBroken: boolean }) {
  const badge = rankingBadges[legacyBroken ? "legacy" : ranking.status];
  const tooltipId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<"hover" | "focus" | "pinned" | null>(null);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(null);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(null);
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape, true);
    };
  }, [open]);

  return <div class="result-ranking" ref={root}
    onPointerEnter={(event) => {
      if (event.pointerType !== "touch") setOpen((current) => current ?? "hover");
    }}
    onPointerLeave={() => setOpen((current) => current === "hover" ? null : current)}>
    <span class="sr-only" role="status" aria-atomic="true">Verification status: {badge.label}</span>
    <button type="button" class={`chip verification-badge verification-badge-${badge.tone}`}
      aria-describedby={tooltipId}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) setOpen("focus");
      }}
      onBlur={() => setOpen(null)}
      onClick={() => setOpen((current) => current === "pinned" ? null : "pinned")}>
      {badge.label}<span class="verification-info" aria-hidden="true">i</span>
    </button>
    <div class="verification-tooltip" id={tooltipId} role="tooltip" hidden={!open}>
      <div class="verification-tooltip-content">
        {badge.message}
        {!legacyBroken && ranking.detail && <> {ranking.detail}</>}
      </div>
    </div>
  </div>;
}

/** The post-run page: result info and actions, with no pair selector. */
export function ResultPage({ id, run, loaded, legacyBroken, decimals, optimalRoute, streak, ranking, loading, raceBusy, ensureLegacy, onReplay, onCopyResult, onCopyLink, onRace }: {
  id: string; run: Run | null; loaded: boolean; legacyBroken: boolean; decimals: number; optimalRoute: boolean;
  streak: number; ranking: RankingStatus; loading: boolean; raceBusy: boolean;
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
    {finished && <VerificationBadge key={"VerificationBadge-" + run.id} ranking={ranking} legacyBroken={legacyBroken} />}
    <div class="result-actions">
      <button type="button" class="plain-button" disabled={loading} onClick={() => onReplay(run)}>replay</button>
      <button type="button" class="plain-button" onClick={() => onCopyLink(from, to)}>copy link</button>
      <Link class="plain-button" to={{ page: "pair", from, to }}>pair page</Link>
      <Link class="plain-button" to={{ page: "run", id: run.id }}>run page</Link>
      <button type="button" class="plain-button" disabled={raceBusy} onClick={() => onRace(from, to, runRules(run))}>race a friend</button>
    </div>
    {run.daily && <p class="daily-line">{run.daily === dayKey() ? "daily pair" : `daily pair · ${run.daily}`}{streak ? ` · ${streak}-day streak` : ""}</p>}
    {optimalRoute && <RouteGraph key={"RouteGraph-" + run.id} result={run} legacyBroken={legacyBroken} ensureLegacy={ensureLegacy} />}
    {finished && <Leaderboard board={boardForRun(run)} heading={run.daily ? "daily leaderboard" : "pair leaderboard"} decimals={decimals} />}
  </main>;
}
