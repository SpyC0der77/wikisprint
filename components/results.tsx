"use client";

import { ChevronRight, Crown, Link2, RotateCcw } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { notify, replay, shuffle, useGame } from "@/lib/game";
import { clicksOf, type Run } from "@/lib/runs";
import { useSettings } from "@/lib/settings";
import { formatTime } from "@/lib/stats";
import { BestRoute } from "./best-route";
import { RouteChart } from "./route-chart";

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-sm text-sub">{label}</div>
      <div className="truncate text-xl text-main">{children}</div>
    </div>
  );
}

const FAILED = { quit: "quit", time: "out of time", clicks: "out of clicks", finished: "" };

function versusBest(run: Run, best: Run | null, decimals: number) {
  if (run.outcome !== "finished") return best ? formatTime(best.timeMs, decimals) : "none yet";
  if (!best) return "first finish";
  const difference = run.timeMs - best.timeMs;
  return `${difference < 0 ? "-" : "+"}${(Math.abs(difference) / 1000).toFixed(Math.max(decimals, 1))}s`;
}

export function Results() {
  const { result: run, previousBest } = useGame();
  const settings = useSettings();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, []);

  if (!run) return null;
  const clicks = clicksOf(run);
  const finished = run.outcome === "finished";
  const record = finished && previousBest !== null && run.timeMs < previousBest.timeMs;
  const key = settings.newPairKey;

  async function copyLink() {
    const link = new URL("/", location.origin);
    link.search = new URLSearchParams({ from: run!.from, to: run!.to }).toString();
    try {
      await navigator.clipboard.writeText(link.href);
      notify("Link copied. Anyone who opens it gets the same pair.");
    } catch {
      notify(link.href, 10_000);
    }
  }

  return (
    <div className="appear flex flex-1 flex-col">
      <div className="my-auto flex flex-col gap-10 py-6">
        <h1 ref={heading} tabIndex={-1} className="text-center text-lg outline-none">
          {run.from} <span className="text-sub">to</span> {run.to}
        </h1>

        <div className="grid items-center gap-8 md:grid-cols-[auto_minmax(0,1fr)] md:gap-14">
          <div className="flex gap-10 md:flex-col md:gap-4">
            <div>
              <div className="flex items-center gap-2 text-2xl text-sub">
                time
                {record && (
                  <span className="inline-flex items-center gap-1 text-sm text-main">
                    <Crown className="size-4" aria-hidden /> new best
                  </span>
                )}
              </div>
              <div className={`text-5xl leading-none tabular-nums sm:text-6xl ${finished ? "text-main" : "text-error"}`}>
                {formatTime(run.timeMs, settings.timerDecimals)}
              </div>
            </div>
            <div>
              <div className="text-2xl text-sub">clicks</div>
              <div className={`text-5xl leading-none tabular-nums sm:text-6xl ${finished ? "text-main" : "text-error"}`}>{clicks}</div>
            </div>
          </div>
          <div className="max-h-[22rem] overflow-y-auto">
            <RouteChart run={run} decimals={settings.timerDecimals} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Stat label="result">{finished ? "finished" : FAILED[run.outcome]}</Stat>
          <Stat label="per click">{clicks ? `${(run.timeMs / clicks / 1000).toFixed(1)}s` : "none"}</Stat>
          <Stat label="articles seen">{new Set(run.steps.map((step) => step.title)).size}</Stat>
          <Stat label={finished ? "vs your best" : "your best"}>{versusBest(run, previousBest, settings.timerDecimals)}</Stat>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-6">
          <button type="button" className="text-btn" onClick={() => void shuffle()}>
            <ChevronRight className="size-5" aria-hidden /> next pair
          </button>
          <button type="button" className="text-btn" onClick={() => void replay()}>
            <RotateCcw className="size-[1.1em]" aria-hidden /> play again
          </button>
          <button type="button" className="text-btn" onClick={() => void copyLink()}>
            <Link2 className="size-[1.1em]" aria-hidden /> copy challenge link
          </button>
        </div>

        {settings.optimalRoute && <BestRoute key={run.id} from={run.from} to={run.to} />}
      </div>

      {settings.keyHints && (
        <p className="hidden justify-center gap-8 text-sm text-sub pointer-fine:flex">
          <span><kbd>enter</kbd> next pair</span>
          {key !== "off" && <span><kbd>shift</kbd> + <kbd>{key}</kbd> play again</span>}
        </p>
      )}
    </div>
  );
}
