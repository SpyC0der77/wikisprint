"use client";

import { ChevronDown, LogOut, RotateCcw, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { accountsEnabled, signOut, syncAll, useSession } from "@/lib/account";
import { setPair, start } from "@/lib/game";
import { clicksOf, useRuns, type Run } from "@/lib/runs";
import { useSettings } from "@/lib/settings";
import { formatDuration, formatTime, summarize } from "@/lib/stats";
import { useHydrated } from "@/lib/store";
import { Activity } from "./activity";
import { HistoryChart } from "./history-chart";
import { RouteChart } from "./route-chart";

const PAGE = 20;
const OUTCOMES = { finished: "", quit: "quit", time: "out of time", clicks: "out of clicks" };

function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-sm text-sub">{label}</div>
      <div className="text-3xl tabular-nums">{value}</div>
      {detail && <div className="truncate text-sm text-sub" title={detail}>{detail}</div>}
    </div>
  );
}

function HistoryRow({ run, decimals }: { run: Run; decimals: number }) {
  const router = useRouter();
  const finished = run.outcome === "finished";
  return (
    <details className="group rounded-lg odd:bg-alt">
      <summary className="grid list-none grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-0.5 rounded-lg px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_6rem_6rem_7rem_auto] sm:px-4 [&::-webkit-details-marker]:hidden">
        <span className="truncate max-sm:col-span-2">
          {run.from} <span className="text-sub">to</span> {run.to}
        </span>
        <span className={`tabular-nums max-sm:row-start-2 ${finished ? "text-main" : "text-sub"}`}>
          {finished ? formatTime(run.timeMs, decimals) : OUTCOMES[run.outcome]}
        </span>
        <span className="text-sm tabular-nums max-sm:row-start-2">{clicksOf(run)} clicks</span>
        <span className="text-sm text-sub max-sm:hidden">
          {new Date(run.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
        </span>
        <ChevronDown className="size-4 text-sub transition-transform group-open:rotate-180 max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1" aria-hidden />
      </summary>
      <div className="flex flex-col gap-4 px-3 pt-2 pb-5 sm:px-4">
        <RouteChart run={run} decimals={decimals} />
        <button
          type="button"
          className="text-btn self-center"
          onClick={() => {
            setPair({ from: run.from, to: run.to });
            router.push("/");
            void start();
          }}
        >
          <RotateCcw className="size-[1em]" aria-hidden /> play this pair again
        </button>
      </div>
    </details>
  );
}

function Runs({ runs, now }: { runs: Run[]; now: number }) {
  const { timerDecimals } = useSettings();
  const [finishedOnly, setFinishedOnly] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const stats = useMemo(() => summarize(runs, now), [runs, now]);
  const finished = useMemo(() => runs.filter((run) => run.outcome === "finished"), [runs]);
  const history = finishedOnly ? finished : runs;
  const time = (ms: number | null) => (ms === null ? "-" : formatTime(ms, timerDecimals));
  const pairOf = (run: Run | null) => (run ? `${run.from} to ${run.to}` : undefined);

  return (
    <>
      <section aria-label="Personal bests" className="grid gap-px overflow-hidden rounded-xl sm:grid-cols-2">
        {[
          { label: "fastest finish", run: stats.fastest, value: time(stats.fastest?.timeMs ?? null) },
          { label: "fewest clicks", run: stats.fewestClicks, value: stats.fewestClicks ? String(clicksOf(stats.fewestClicks)) : "-" },
        ].map(({ label, run, value }) => (
          <div key={label} className="min-w-0 bg-alt px-6 py-5 text-center">
            <div className="text-sm text-sub">{label}</div>
            <div className="text-4xl text-main tabular-nums">{value}</div>
            <div className="truncate text-sm">{pairOf(run) ?? "finish a run to set this"}</div>
          </div>
        ))}
      </section>

      <Activity days={stats.days} now={now} />

      <section aria-label="Statistics" className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">
        <Figure label="average time" value={time(stats.averageMs)} />
        <Figure label="average of last 10" value={time(stats.average10Ms)} />
        <Figure label="median time" value={time(stats.medianMs)} />
        <Figure label="average per click" value={stats.msPerClick === null ? "-" : `${(stats.msPerClick / 1000).toFixed(1)}s`} />
        <Figure label="average clicks" value={stats.averageClicks?.toFixed(1) ?? "-"} />
        <Figure label="links followed" value={stats.totalClicks.toLocaleString()} />
        <Figure label="different articles" value={stats.uniqueArticles.toLocaleString()} />
        <Figure label="day streak" value={String(stats.currentStreak)} detail={`longest ${stats.longestStreak}`} />
      </section>

      <HistoryChart runs={finished} decimals={timerDecimals} />

      {stats.topArticles.length > 0 && (
        <section>
          <h2 className="mb-3 text-sub">articles you pass through most</h2>
          <ol className="flex flex-wrap gap-2">
            {stats.topArticles.map(([title, count]) => (
              <li key={title} className="rounded-lg bg-alt px-3 py-1.5">
                {title} <span className="text-sub">{count}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 className="text-sub">history</h2>
          <button type="button" className="text-btn text-sm" aria-pressed={finishedOnly} onClick={() => setFinishedOnly(!finishedOnly)}>
            {finishedOnly ? "show every run" : "show only finishes"}
          </button>
        </div>
        {history.slice(0, shown).map((run) => (
          <HistoryRow key={run.id} run={run} decimals={timerDecimals} />
        ))}
        {history.length > shown && (
          <button type="button" className="btn mt-4 w-full" onClick={() => setShown(shown + PAGE * 2)}>
            show more
          </button>
        )}
      </section>
    </>
  );
}

export function ProfileView() {
  const runs = useRuns();
  const hydrated = useHydrated();
  const { account, sync } = useSession();
  const [now] = useState(() => Date.now());
  const finished = runs.filter((run) => run.outcome === "finished").length;
  if (!hydrated) return null;

  return (
    <div className="flex flex-col gap-12 pt-4">
      <section className="flex flex-wrap items-center gap-x-10 gap-y-6">
        <div className="flex min-w-0 items-center gap-4">
          <div className="grid size-16 shrink-0 place-items-center rounded-full bg-alt text-sub">
            <User className="size-8" aria-hidden />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-3xl">{account ? account.name || "runner" : "guest"}</h1>
            <p className="text-sm text-sub">
              {account
                ? `joined ${new Date(account.joined).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`
                : "runs are saved in this browser"}
            </p>
          </div>
        </div>
        <div className="flex flex-1 flex-wrap gap-x-10 gap-y-4">
          <Figure label="runs started" value={runs.length.toLocaleString()} />
          <Figure
            label="runs finished"
            value={finished.toLocaleString()}
            detail={runs.length ? `${Math.round((finished / runs.length) * 100)}%` : undefined}
          />
          <Figure label="time racing" value={formatDuration(runs.reduce((sum, run) => sum + run.timeMs, 0))} />
        </div>
        {account ? (
          <button type="button" className="text-btn" onClick={() => void signOut()}>
            <LogOut className="size-[1.1em]" aria-hidden /> sign out
          </button>
        ) : (
          accountsEnabled && (
            <Link href="/login" className="btn">
              sign in to sync
            </Link>
          )
        )}
      </section>

      {sync === "failed" && (
        <p role="alert" className="flex flex-wrap items-center gap-x-4 rounded-lg bg-alt px-4 py-2">
          <span className="flex-1">Your runs are safe in this browser, but they haven&apos;t synced.</span>
          <button type="button" className="text-btn text-text" onClick={() => void syncAll()}>
            try again
          </button>
        </p>
      )}

      {runs.length > 0 ? (
        <Runs runs={runs} now={now} />
      ) : (
        <div className="my-auto py-16 text-center">
          <p className="text-xl">No runs yet.</p>
          <p className="mt-1 mb-6 text-sub">Finish one and your times, routes and streaks show up here.</p>
          <Link href="/" className="btn" data-primary>
            play
          </Link>
        </div>
      )}
    </div>
  );
}
