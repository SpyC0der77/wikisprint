// Saving to the server costs writes from a daily allowance shared by every player (see shared/budget.ts), so saves
// wait on the device in an outbox and go out together in one sync call. The server's budget level sets the wait.
import { getIdentity } from "lakebed/client";
import { BUDGETS, isBudgetLevel, type Budget } from "../shared/budget";

let budget: Budget = BUDGETS.busy;
export const currentBudget = () => budget;
/** Adopts the budget level a server response carried. */
export function noteBudget(value: unknown) {
  const level = (value as { level?: unknown } | null)?.level;
  if (isBudgetLevel(level)) budget = BUDGETS[level];
}

/** Headers that tell an endpoint who is calling: guests send a cookie by themselves, signed-in players need this. */
export function identityHeaders(): Record<string, string> {
  const token = getIdentity()?.token;
  return token ? { "X-Lakebed-Token": token } : {};
}

export type Place = { board: string; rank: number | null; total: number; improves: boolean };
export type Check = { ranked: boolean; reason?: string; provisional?: boolean; daily?: boolean; boards?: string[]; finish?: string; places?: Place[]; urgent?: boolean };

/** Asks the server to judge a finished run, which costs no write. Null if the server couldn't be reached. */
export async function checkRun(runId: string, payload: string): Promise<Check | null> {
  try {
    const response = await fetch("/api/check", { method: "POST", headers: { "Content-Type": "application/json", ...identityHeaders() }, body: JSON.stringify({ runId, payload }) });
    if (!response.ok) return null;
    const data = await response.json() as Check & { budget?: unknown };
    noteBudget(data.budget);
    return data;
  } catch { return null; }
}

type OutRun = { runId: string; startedAt: number; payload: string; finish?: string; boards?: string[]; provisional?: boolean };
type Verdict = { runId: string; broken: boolean; at: number };
type Box = { runs: OutRun[]; verdicts: Verdict[]; settings?: string; since: number | null };

const OUTBOX_KEY = "wikisprint.outbox.v1";
const MAX_RUNS_PER_SYNC = 100;
const MAX_BYTES_PER_SYNC = 256_000;
/** Enough runs waiting to send at once, whatever the timer says. */
const FULL = 25;

function loadBox(): Box {
  try {
    const value = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? "{}");
    return {
      runs: Array.isArray(value.runs) ? value.runs : [],
      verdicts: Array.isArray(value.verdicts) ? value.verdicts : [],
      settings: typeof value.settings === "string" ? value.settings : undefined,
      since: typeof value.since === "number" ? value.since : null,
    };
  } catch { return { runs: [], verdicts: [], since: null }; }
}

export type Outbox = ReturnType<typeof createOutbox>;

/** Lets the app add fields to a sync (a new history file) and hear how it went. */
export type OutboxHooks = {
  /** True when the app has something to send even with the outbox empty. */
  pending?: () => boolean;
  /** Extra fields for the next sync, or null. A throw skips them for this send. */
  prepare?: () => Promise<Record<string, unknown> | null>;
  sent?: (result: unknown, extra: Record<string, unknown> | null) => void;
  failed?: (extra: Record<string, unknown> | null) => void;
};

export function createOutbox(send: (batch: string) => Promise<unknown>, hooks: OutboxHooks = {}) {
  let box = loadBox();
  let timer: number | undefined;
  let dueAt = Infinity;
  let sending = false;
  const persist = () => { try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(box)); } catch {} };
  const empty = () => !box.runs.length && !box.verdicts.length && box.settings === undefined;
  const idle = () => empty() && !hooks.pending?.();

  /** Sends within `delay`, or sooner if a send is already due sooner. */
  function within(delay: number) {
    if (idle()) return;
    const at = Date.now() + Math.max(0, delay);
    if (at >= dueAt) return;
    dueAt = at;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), Math.max(0, delay));
  }
  function touched(delay: number) {
    box.since ??= Date.now();
    persist();
    within(box.runs.length >= FULL ? 0 : delay);
  }

  async function flush() {
    window.clearTimeout(timer);
    dueAt = Infinity;
    if (sending || idle()) return;
    sending = true;
    let extra: Record<string, unknown> | null = null;
    try { extra = (await hooks.prepare?.()) ?? null; } catch { extra = null; }
    // Nothing queued and the extra couldn't be prepared: a sync now would spend a write on nothing.
    if (empty() && !extra) { sending = false; within(Math.max(60_000, budget.flushMs)); return; }
    const runs: OutRun[] = [];
    let size = 0;
    for (const run of box.runs) {
      const bytes = run.payload.length + 200;
      if (runs.length >= MAX_RUNS_PER_SYNC || (runs.length && size + bytes > MAX_BYTES_PER_SYNC)) break;
      runs.push(run); size += bytes;
    }
    const verdicts = box.verdicts.slice(0, 200);
    const settings = box.settings;
    try {
      const result = await send(JSON.stringify({ runs, verdicts, ...(settings !== undefined ? { settings } : {}), ...(extra ?? {}) }));
      hooks.sent?.(result, extra);
      // Provisional runs the server couldn't check against Wikipedia yet stay queued for another try.
      const deferred = new Set(Array.isArray((result as { deferred?: unknown } | null)?.deferred)
        ? ((result as { deferred: unknown[] }).deferred.filter((id): id is string => typeof id === "string"))
        : []);
      const sentRuns = new Set(runs.filter((run) => !deferred.has(run.runId)).map((run) => run.runId));
      box = {
        runs: box.runs.filter((run) => !sentRuns.has(run.runId)),
        verdicts: box.verdicts.filter((verdict) => !verdicts.includes(verdict)),
        // Settings changed while sending stay queued.
        settings: box.settings === settings ? undefined : box.settings,
        since: null,
      };
      if (!empty()) box.since = Date.now();
      persist();
      sending = false;
      if (!idle()) {
        const otherToSend = box.runs.some((run) => !deferred.has(run.runId)) || box.verdicts.length > 0 || box.settings !== undefined || !!hooks.pending?.();
        // Deferred runs are checked a few per sync, so retry them later instead of spinning while writes last.
        if (otherToSend) within(runs.length >= MAX_RUNS_PER_SYNC ? 1_000 : budget.flushMs);
        else if (deferred.size > 0) within(Math.max(budget.flushMs, 5 * 60_000));
      }
    } catch {
      // Offline, or the deploy is out of writes for today: keep everything and try again later.
      hooks.failed?.(extra);
      sending = false;
      within(Math.max(60_000, budget.flushMs));
    }
  }

  return {
    flush,
    /** Something outside the outbox (see hooks.pending) wants sending within `delay`. */
    poke: within,
    /** A run just played. Urgent when it changes a board people can see. */
    addRun(run: OutRun, urgent: boolean) {
      box.runs = [...box.runs.filter((queued) => queued.runId !== run.runId), run];
      touched(urgent ? budget.urgentFlushMs : budget.flushMs);
    },
    /** Runs this device has that the server doesn't (found when the cloud copy loads). */
    addMissing(runs: OutRun[]) {
      const queued = new Set(box.runs.map((run) => run.runId));
      const fresh = runs.filter((run) => !queued.has(run.runId));
      if (!fresh.length) return;
      box.runs = [...box.runs, ...fresh];
      touched(budget.flushMs);
    },
    addVerdict(verdict: Verdict) {
      box.verdicts = [...box.verdicts.filter((queued) => queued.runId !== verdict.runId), verdict];
      touched(budget.flushMs);
    },
    setSettings(payload: string) {
      box.settings = payload;
      touched(budget.flushMs);
    },
    /** Settings changed here that the server hasn't got yet; they beat the cloud copy on load. */
    pendingSettings: () => box.settings,
    hasRun: (runId: string) => box.runs.some((run) => run.runId === runId),
    clearRuns() {
      box = { ...box, runs: [], verdicts: [] };
      persist();
    },
    /** After a page load: send what an earlier visit left waiting, sooner if it has waited its full time already. */
    resume() {
      if (idle()) return;
      const waited = Date.now() - (box.since ?? Date.now());
      within(Math.max(3_000, budget.flushMs - waited));
    },
  };
}
