// The run itself: which pair is up, the clock, and where the player is.

import { currentRules, instantPair, nextPair, type Pair } from "./pairs";
import { addRun, runsStore, type Outcome, type Run, type Step } from "./runs";
import { getSettings, rollRandomTheme } from "./settings";
import { getMode } from "./mode";
import { playClick, playFinish } from "./sound";
import { bestFor } from "./stats";
import { createStore, readJson, useStore, writeJson } from "./store";
import { canonical, readTitle } from "./titles";
import { load, peek, resetAhead, WikiError, type Article } from "./wiki";

export interface Game {
  phase: "idle" | "running" | "done";
  pair: Pair;
  /** True while a pair or the first article is still downloading. */
  preparing: boolean;
  article: Article | null;
  /** Title being downloaded after a click that wasn't loaded ahead. */
  loading: string | null;
  steps: Step[];
  result: Run | null;
  /** Best earlier time on this pair, from before this result. */
  previousBest: Run | null;
  notice: string | null;
}

const EMPTY: Game = {
  phase: "idle",
  pair: { from: "", to: "" },
  preparing: false,
  article: null,
  loading: null,
  steps: [],
  result: null,
  previousBest: null,
  notice: null,
};

export const gameStore = createStore<Game>(EMPTY);
export const useGame = () => useStore(gameStore, EMPTY);

const get = gameStore.get;
const patch = (changes: Partial<Game>) => gameStore.set({ ...get(), ...changes });
const messageFrom = (error: unknown) =>
  error instanceof WikiError ? error.message : "Something went wrong. Try again.";

// --- notices ----------------------------------------------------------------

let noticeTimer: ReturnType<typeof setTimeout>;

export function notify(notice: string, ms = 4000) {
  clearTimeout(noticeTimer);
  patch({ notice });
  noticeTimer = setTimeout(() => patch({ notice: null }), ms);
}

// --- clock ------------------------------------------------------------------

// Wall time, so a refresh mid-run doesn't stop the clock. Time spent waiting
// for a download is taken off, so a slow connection never costs you a run.
let startedAt = 0;
let waited = 0;
let waitingSince: number | null = null;
let limitTimer: ReturnType<typeof setTimeout>;

export function elapsed() {
  return (waitingSince ?? Date.now()) - startedAt - waited;
}

function pauseClock() {
  waitingSince ??= Date.now();
  clearTimeout(limitTimer);
}

function resumeClock() {
  if (waitingSince !== null) waited += Date.now() - waitingSince;
  waitingSince = null;
  clearTimeout(limitTimer);
  const { timeLimit } = getSettings();
  if (timeLimit) limitTimer = setTimeout(() => end("time", timeLimit * 1000), Math.max(0, timeLimit * 1000 - elapsed()));
}

// --- choosing a pair --------------------------------------------------------

let choice = 0;
/** The settings the current pair was dealt under, or null if the player picked it. */
let dealtUnder: string | null = null;

export async function shuffle() {
  const mine = ++choice;
  dealtUnder = currentRules();
  const first = get().pair.from === "" ? instantPair() : null;
  patch({ phase: "idle", article: null, result: null, preparing: !first, ...(first && { pair: first }) });
  if (first) {
    // Something to look at right away, then get it ready to start.
    const downloaded = Promise.all([load(first.from), load(first.to)]);
    void Promise.all([nextPair(), downloaded]).then(
      ([spare, [article]]) => {
        // A first-ever pair hasn't been checked for a direct link yet.
        const untouched = mine === choice && get().phase === "idle";
        if (untouched && getSettings().avoidDirect && article.links.includes(first.to)) patch({ pair: spare });
      },
      () => {},
    );
    return;
  }
  try {
    const pair = await nextPair();
    if (mine === choice) patch({ pair, preparing: false });
  } catch (error) {
    if (mine !== choice) return;
    patch({ preparing: false });
    notify(messageFrom(error), 8000);
  }
}

export function setPair(changes: Partial<Pair>) {
  choice++;
  dealtUnder = null;
  patch({ pair: { ...get().pair, ...changes }, preparing: false });
}

// --- running ----------------------------------------------------------------

const ACTIVE_KEY = "wikisprint.active";
let visit = 0;
let trail: string[] = [];
let target = "";

function remember() {
  const { pair, steps } = get();
  writeJson(ACTIVE_KEY, { pair, steps, startedAt, waited, trail }, "sessionStorage");
}

/** Starts the pair that's up. Returns false if an article couldn't be opened. */
export async function start(): Promise<boolean> {
  const { pair, phase } = get();
  if (phase === "running") return false;
  const from = readTitle(pair.from);
  const to = readTitle(pair.to);
  if (!from || !to) {
    notify("Pick a start and a target first.");
    return false;
  }
  const mine = ++choice;
  let first = peek(from);
  let last = peek(to);
  if (!first || !last) {
    patch({ preparing: true });
    try {
      [first, last] = await Promise.all([load(from), load(to)]);
    } catch (error) {
      if (mine === choice) {
        patch({ preparing: false });
        notify(messageFrom(error), 6000);
      }
      return false;
    }
    if (mine !== choice) return false;
  }
  if (first.title === last.title) {
    patch({ preparing: false });
    notify("Those are the same article. Pick two different ones.");
    return false;
  }

  rollRandomTheme();
  target = last.title;
  trail = [first.title];
  resetAhead();
  startedAt = Date.now();
  waited = 0;
  waitingSince = null;
  patch({
    phase: "running",
    pair: { from: first.title, to: last.title },
    preparing: false,
    article: first,
    loading: null,
    steps: [{ title: first.title, at: 0 }],
    result: null,
    previousBest: null,
    notice: null,
  });
  resumeClock();
  remember();
  return true;
}

function arrive(article: Article, at: number, back?: true) {
  if (back) trail.pop();
  else trail.push(article.title);
  resetAhead();
  patch({
    article,
    loading: null,
    steps: [...get().steps, back ? { title: article.title, at, back } : { title: article.title, at }],
  });
  if (article.title === target) return end("finished", at);
  const { clickLimit } = getSettings();
  if (clickLimit && get().steps.length - 1 >= clickLimit) return end("clicks", at);
  resumeClock();
  remember();
}

async function move(title: string, back?: true) {
  const mine = ++visit;
  const at = elapsed();
  playClick();
  const here = peek(title);
  if (here) return arrive(here, at, back);

  pauseClock();
  patch({ loading: title });
  try {
    const article = await load(title);
    if (mine === visit && get().phase === "running") arrive(article, at, back);
  } catch (error) {
    if (mine !== visit || get().phase !== "running") return;
    patch({ loading: null });
    resumeClock();
    notify(messageFrom(error));
  }
}

export function follow(title: string) {
  if (get().phase !== "running" || get().loading) return;
  if (getSettings().banned.some((name) => canonical(name) === title)) {
    notify(`${title} is on your banned list.`);
    return;
  }
  void move(title);
}

export function goBack() {
  if (get().phase !== "running" || get().loading) return;
  if (!getSettings().back) return notify("Going back is blocked in your settings.");
  const previous = trail.at(-2);
  if (!previous) return notify("This is where you started.");
  void move(previous, true);
}

export function end(outcome: Outcome, timeMs = elapsed()) {
  const { phase, pair, steps } = get();
  if (phase !== "running") return;
  visit++;
  clearTimeout(limitTimer);
  sessionStorage.removeItem(ACTIVE_KEY);
  resetAhead();

  const run: Run = {
    id: crypto.randomUUID(),
    from: pair.from,
    to: pair.to,
    mode: getMode(),
    startedAt,
    timeMs: Math.round(timeMs),
    outcome,
    steps: steps.map((step) => ({ ...step, at: Math.round(step.at) })),
  };
  const previousBest = bestFor(runsStore.get(), run.from, run.to);
  addRun(run);
  patch({ phase: "done", result: run, previousBest, loading: null, notice: null });
  if (outcome === "finished") playFinish();
  if (outcome === "quit" || run.mode === "zen") {
    const result = outcome === "quit" ? null : run;
    void shuffle();
    patch({ result });
  }
}

export function replay() {
  patch({ phase: "idle", article: null });
  return start();
}

let opened = false;

/** Call when the play page shows. Decides what the player sees first. */
export async function open() {
  if (opened) {
    // Back from settings, where the random pair rules may have changed.
    if (get().phase === "idle" && dealtUnder !== null && dealtUnder !== currentRules()) void shuffle();
    return;
  }
  opened = true;
  if (get().phase !== "idle" || get().pair.from) return;
  const link = new URLSearchParams(location.search);
  const from = link.get("from");
  const to = link.get("to");
  if (from && to) {
    history.replaceState(null, "", "/");
    setPair({ from: readTitle(from), to: readTitle(to) });
    // Have both ready, so start is instant.
    void Promise.all([load(from), load(to)]).catch(() => {});
    return;
  }
  if (!(await resume())) void shuffle();
}

/** Picks an interrupted run back up after a refresh. */
async function resume() {
  const saved = readJson<{ pair: Pair; steps: Step[]; startedAt: number; waited: number; trail: string[] } | null>(
    ACTIVE_KEY,
    null,
    "sessionStorage",
  );
  if (!saved || get().phase !== "idle") return false;
  ({ startedAt, waited, trail } = saved);
  target = saved.pair.to;
  waitingSince = Date.now();
  const current = saved.steps.at(-1)!.title;
  patch({ phase: "running", pair: saved.pair, steps: saved.steps, loading: current });
  try {
    patch({ article: await load(current), loading: null });
    resumeClock();
  } catch (error) {
    end("quit");
    notify(messageFrom(error));
  }
  return true;
}
