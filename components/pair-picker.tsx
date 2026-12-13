"use client";

import { ArrowRight, Shuffle } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { setPair, shuffle, start, useGame } from "@/lib/game";
import { setMode, useMode } from "@/lib/mode";
import { clicksOf } from "@/lib/runs";
import { useSettings } from "@/lib/settings";
import { formatTime } from "@/lib/stats";
import { describe, peekDescription } from "@/lib/wiki";
import { ArticleInput } from "./article-input";

function Description({ title }: { title: string }) {
  const [fetched, setFetched] = useState({ title: "", text: "" });

  useEffect(() => {
    // A pair that was dealt ahead already has its byline in the cache.
    if (!title.trim() || peekDescription(title) !== undefined) return;
    let current = true;
    const timer = setTimeout(() => {
      describe(title).then(
        (text) => current && setFetched({ title, text }),
        () => {},
      );
    }, 120);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [title]);

  const text = peekDescription(title) ?? (fetched.title === title ? fetched.text : "");
  return <p className="line-clamp-2 min-h-6 text-sub">{text}</p>;
}

/** Long titles shrink to stay on one line. */
const fit = (title: string) => ({ "--chars": Math.max(title.length, 12) }) as CSSProperties;
// No radius: the box is transparent, and a radius would clip the selection
// highlight into a rounded left edge while its right edge stays square.
const BIG = "w-full bg-transparent text-[length:max(1.15rem,min(3.25rem,calc(100cqw/var(--chars)/0.63)))] leading-tight";

function End({ side, title }: { side: "from" | "to"; title: string }) {
  const settings = useSettings();
  const color = side === "to" ? "text-main" : "text-text";
  return (
    <div className="grid grid-cols-[3rem_1fr] items-baseline gap-x-2 sm:grid-cols-[4.5rem_1fr] sm:gap-x-4">
      <span className="text-sub sm:text-xl">{side}</span>
      <div className="@container min-w-0" style={fit(title)}>
        <ArticleInput
          label={side === "from" ? "Start article" : "Target article"}
          className={`${BIG} ${color} outline-offset-8 focus-visible:outline-none`}
          placeholder={side === "from" ? "start article" : "target article"}
          value={title}
          onChange={(value) => setPair({ [side]: value })}
          onEnter={() => void start()}
        />
        {settings.descriptions && <Description title={title} />}
      </div>
    </div>
  );
}

/** Zen shows the pair as plain text, centred and uneditable. */
function ZenEnd({ side, title }: { side: "from" | "to"; title: string }) {
  const settings = useSettings();
  const color = side === "to" ? "text-main" : "text-text";
  return (
    <div className="flex w-full flex-col items-center gap-1">
      <span className="text-sm text-sub">{side}</span>
      <div className="@container w-full" style={fit(title)}>
        <p className={`${BIG} ${color} truncate text-center`}>{title}</p>
      </div>
      {settings.descriptions && <Description title={title} />}
    </div>
  );
}

export function PairPicker() {
  const { pair, preparing, result } = useGame();
  const settings = useSettings();
  const zen = useMode() === "zen";
  const key = settings.newPairKey;

  const go = (
    <button type="button" className="btn px-6" data-primary onClick={() => void start()} disabled={preparing}>
      {zen ? "go" : "start"}
      <ArrowRight className="size-[1.1em]" aria-hidden />
    </button>
  );
  const skip = (
    <button type="button" className="text-btn px-4" onClick={() => void shuffle()}>
      <Shuffle className="size-[1.1em]" aria-hidden />
      {zen ? "skip" : "random"}
    </button>
  );

  if (zen) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-12 py-20 text-center">
        <button
          type="button"
          className="text-btn fixed top-3 left-1/2 -translate-x-1/2 px-3 text-sm text-main"
          title="leave zen (z)"
          onClick={() => setMode("sprint")}
        >
          zen
        </button>
        <ZenEnd side="from" title={pair.from} />
        <ZenEnd side="to" title={pair.to} />
        <div className="flex items-center gap-3">
          {go}
          {skip}
        </div>
        {settings.keyHints && (
          <p className="hidden gap-8 text-sm text-sub pointer-fine:flex">
            <span><kbd>enter</kbd> go</span>
            {key !== "off" && <span><kbd>{key}</kbd> skip</span>}
            <span><kbd>z</kbd> sprint</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <section className="my-auto flex flex-col gap-8 py-6 sm:gap-10" aria-label="Choose articles">
        {result && (
          <p className="appear ml-[3.5rem] sm:ml-[5.5rem] text-sub" role="status">
            <span className="text-text">{result.from}</span> to <span className="text-text">{result.to}</span>{" "}
            {result.outcome === "finished" ? "in" : "failed after"}{" "}
            <span className="text-main">{formatTime(result.timeMs, settings.timerDecimals)}</span>, {clicksOf(result)} clicks
          </p>
        )}

        <div className="flex flex-col gap-6">
          <End side="from" title={pair.from} />
          <End side="to" title={pair.to} />
        </div>

        <div className="ml-[3.5rem] sm:ml-[5.5rem] flex items-center gap-3">
          {go}
          {skip}
        </div>
      </section>

      {settings.keyHints && (
        <p className="hidden justify-center gap-8 text-sm text-sub pointer-fine:flex">
          <span><kbd>enter</kbd> start</span>
          {key !== "off" && <span><kbd>{key}</kbd> random pair</span>}
        </p>
      )}
    </div>
  );
}
