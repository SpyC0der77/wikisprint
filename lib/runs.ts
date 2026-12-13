import { createStore, readJson, useStore, writeJson } from "./store";

export interface Step {
  title: string;
  /** Milliseconds on the clock when this article opened. */
  at: number;
  back?: true;
}

export type Outcome = "finished" | "quit" | "time" | "clicks";

export interface Run {
  id: string;
  from: string;
  to: string;
  mode: "sprint" | "zen";
  startedAt: number;
  timeMs: number;
  outcome: Outcome;
  /** Starts with the first article, so clicks are steps.length - 1. */
  steps: Step[];
}

export const clicksOf = (run: Run) => run.steps.length - 1;

const LOCAL_LIMIT = 2000;
const NO_RUNS: Run[] = [];
const keyFor = (userId: string | null) => `wikisprint.runs.${userId ?? "guest"}`;

let owner: string | null = null;

/** Newest first. */
export const runsStore = createStore<Run[]>(
  typeof window === "undefined" ? NO_RUNS : readJson<Run[]>(keyFor(null), NO_RUNS),
);

export const useRuns = () => useStore(runsStore, NO_RUNS);

function save(runs: Run[]) {
  runsStore.set(runs);
  writeJson(keyFor(owner), runs.slice(0, LOCAL_LIMIT));
}

/** Adds runs that aren't here yet, keeping newest first. */
export function mergeRuns(incoming: Run[]) {
  const known = new Set(runsStore.get().map((run) => run.id));
  const fresh = incoming.filter((run) => !known.has(run.id));
  if (fresh.length) save([...fresh, ...runsStore.get()].sort((a, b) => b.startedAt - a.startedAt));
}

let afterAdd: (run: Run) => void = () => {};

/** Lets the account code upload each new run without this file knowing about it. */
export function onRunAdded(listener: (run: Run) => void) {
  afterAdd = listener;
}

export function addRun(run: Run) {
  save([run, ...runsStore.get()]);
  afterAdd(run);
}

export function clearRuns() {
  save([]);
}

/** Switches to an account's runs. Runs played as a guest move into the account. */
export function switchOwner(userId: string | null) {
  if (userId === owner) return;
  const guestRuns = owner === null ? runsStore.get() : [];
  owner = userId;
  runsStore.set(readJson<Run[]>(keyFor(userId), NO_RUNS));
  if (userId && guestRuns.length) {
    mergeRuns(guestRuns);
    writeJson(keyFor(null), []);
  }
}
