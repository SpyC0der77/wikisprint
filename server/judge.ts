// Run judging, kept free of Lakebed imports and database access so it can be tested on its own (see test/).
// Anything that talks to Wikipedia or reads the clock is passed in.

/** How far a claimed time may undercut the server's own clock (network latency both ways, plus margin). */
export const SLACK_MS = 2500;
/** Verified runs longer than this are saved but not ranked: checking them would take too many Wikipedia calls. */
export const MAX_VERIFIED_CLICKS = 120;

// via: the link text clicked, when it redirected to a different title. back: a browser-back step, not a link click.
export type Step = { title: string; via?: string; back?: boolean };
export type ParsedRun = { outcome: string; timeMs: number; steps: Step[]; daily?: string; rules: string; start?: { at: number; token: string } };

export function parseRun(payload: string): ParsedRun | null {
  let data: Record<string, unknown>;
  try { data = JSON.parse(payload); } catch { return null; }
  if (!data || typeof data !== "object") return null;
  const timeMs = data.timeMs;
  if (typeof timeMs !== "number" || !Number.isFinite(timeMs) || timeMs <= 0 || timeMs > 86_400_000) return null;
  if (!Array.isArray(data.steps) || data.steps.length < 1 || data.steps.length > 1000) return null;
  const steps: Step[] = [];
  for (const raw of data.steps) {
    if (!raw || typeof raw !== "object") return null;
    const { title, via, back } = raw as { title?: unknown; via?: unknown; back?: unknown };
    if (typeof title !== "string" || title.length === 0 || title.length > 300) return null;
    const step: Step = { title };
    if (typeof via === "string" && via.length > 0 && via.length <= 300 && via !== title) step.via = via;
    if (back === true) step.back = true;
    steps.push(step);
  }
  const start = data.start as { at?: unknown; token?: unknown } | undefined;
  return {
    outcome: String(data.outcome ?? ""),
    timeMs: Math.round(timeMs),
    steps,
    daily: typeof data.daily === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.daily) ? data.daily : undefined,
    rules: data.rules === "nofind" || data.rules === "links" ? data.rules : "classic",
    start: start && typeof start.at === "number" && typeof start.token === "string" ? { at: start.at, token: start.token } : undefined,
  };
}

export const rulesPrefix = (rules: string) => (rules === "classic" ? "" : `${rules}/`);

// ---------- signing ----------

export function toBase64Url(bytes: ArrayBuffer) {
  let text = "";
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sign(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

export async function sha256(text: string) {
  return toBase64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** A start token signs the server time a run began, for one player. A run can never claim to be faster than that clock. */
export function startToken(secret: string, userId: string, at: number) {
  return sign(secret, `start|${userId}|${at}`);
}

/**
 * What a finish token signs: this player's exact run, and the boards it earned. sync records only what it names.
 * A provisional token (the route couldn't be checked yet) signs a different message, so it can't pass as a checked one.
 */
export const finishMessage = (ownerId: string, runId: string, payloadHash: string, boards: string[], provisional = false) =>
  `finish|${ownerId}|${runId}|${payloadHash}|${boards.join("\n")}${provisional ? "|provisional" : ""}`;

// ---------- route checks ----------

/** Asks Wikipedia's action API. Null when it can't be reached or answers with an error. */
export type AskWiki = (params: Record<string, string>) => Promise<any | null>;

/** Maps every title Wikipedia normalized or followed a redirect for to the title it landed on. */
export function resolver(data: any) {
  const map = new Map<string, string>();
  for (const entry of data?.query?.normalized ?? []) map.set(entry.from, entry.to);
  for (const entry of data?.query?.redirects ?? []) map.set(entry.from, entry.to);
  return (title: string) => { let current = title; for (let i = 0; i < 4 && map.has(current); i++) current = map.get(current)!; return current; };
}

export type Verdict = "ok" | "bad" | "unknown";

/**
 * Checks that each step of a route is a real link on the page before it, using Wikipedia's link table.
 * "unknown" means Wikipedia could not be asked (timeout, outage). That is the server's problem, not the player's:
 * such a run is ranked provisionally and checked again when it is saved.
 */
export async function verifyRoute(steps: Step[], ask: AskWiki): Promise<Verdict> {
  if (steps.length < 2) return "bad";
  if (steps.length - 1 > MAX_VERIFIED_CLICKS) return "bad";
  // A back step returns to a page already visited, so it needs no link. Checked first: it needs no Wikipedia call.
  const seen = new Set<string>([steps[0].title]);
  for (const step of steps.slice(1)) {
    if (step.back && !seen.has(step.title)) return "bad";
    seen.add(step.title);
  }
  // 1. A step reached through a redirect stores the link it clicked (via) and the article it landed on (title).
  const vias = [...new Set(steps.slice(1).filter((step) => step.via && !step.back).map((step) => step.via!))];
  for (let i = 0; i < vias.length; i += 50) {
    const chunk = vias.slice(i, i + 50);
    const data = await ask({ action: "query", titles: chunk.join("|"), redirects: "1" });
    if (!data) return "unknown";
    const resolve = resolver(data);
    for (const step of steps.slice(1)) if (step.via && !step.back && chunk.includes(step.via) && resolve(step.via) !== step.title) return "bad";
  }
  // 2. Each page must link to the next step's link text, in chunks of at most 50 titles per side.
  const pairs = steps.slice(0, -1).flatMap((step, i) => (steps[i + 1].back ? [] : [{ source: step.title, link: steps[i + 1].via ?? steps[i + 1].title }]));
  for (let i = 0; i < pairs.length; i += 40) {
    const chunk = pairs.slice(i, i + 40);
    const sources = [...new Set(chunk.map((pair) => pair.source))];
    const links = [...new Set(chunk.map((pair) => pair.link))];
    const data = await ask({ action: "query", prop: "links", titles: sources.join("|"), pltitles: links.join("|"), pllimit: "max", redirects: "1" });
    if (!data) return "unknown";
    if (data.continue) return "unknown";
    const resolve = resolver(data);
    const linked = new Map<string, Set<string>>();
    for (const page of data.query?.pages ?? []) linked.set(page.title, new Set((page.links ?? []).map((link: { title: string }) => link.title)));
    const linkResolve = new Map<string, string>(); // pltitles are normalized too ("foo" -> "Foo")
    for (const entry of data.query?.normalized ?? []) linkResolve.set(entry.from, entry.to);
    for (const pair of chunk) {
      const found = linked.get(resolve(pair.source));
      if (!found || !found.has(linkResolve.get(pair.link) ?? pair.link)) return "bad";
    }
  }
  return "ok";
}

/** The daily pair for a date, from that day's candidates: the first pair of two real, different, not-one-click articles. */
export async function computeDaily(candidates: [string, string][], ask: AskWiki): Promise<{ from: string; to: string } | null> {
  for (const [from, to] of candidates) {
    const names = await ask({ action: "query", titles: `${from}|${to}`, redirects: "1" });
    if (!names) return null;
    const resolve = resolver(names);
    const F = resolve(from), T = resolve(to);
    const missing = (names.query?.pages ?? []).some((page: { missing?: boolean }) => page.missing);
    if (missing || F === T) continue;
    const links = await ask({ action: "query", prop: "links", titles: F, pltitles: T, pllimit: "max" });
    if (!links) return null;
    if ((links.query?.pages?.[0]?.links ?? []).length > 0) continue;
    return { from: F, to: T };
  }
  return null;
}

// ---------- judging ----------

export type Judgement = { ranked: boolean; reason?: string; daily: boolean; boards: string[]; provisional: boolean };

export type JudgeDeps = {
  ownerId: string;
  now: number;
  /** The start-token secret, or null if the deploy has none yet. */
  secret: string | null;
  verify: (steps: Step[]) => Promise<Verdict>;
  /** The stored or computed daily pair for a date, or null if it can't be known. */
  dailyPair: (date: string) => Promise<{ from: string; to: string } | null>;
  dayKey: (ms: number) => string;
};

/**
 * Decides whether a finished run goes on the boards, and which ones. It only reads, so it runs in a read-only
 * endpoint at the moment a run finishes (when its time can still be checked against the server clock) and costs
 * no write. Never throws.
 */
export async function judgeRun(run: ParsedRun, deps: JudgeDeps): Promise<Judgement> {
  const no = (reason: string): Judgement => ({ ranked: false, reason, daily: false, boards: [], provisional: false });
  if (run.outcome !== "finished" || run.steps.length < 2) return no("Only finished runs are ranked.");
  const from = run.steps[0].title, to = run.steps[run.steps.length - 1].title;
  if (from === to) return no("Start and target are the same.");
  const { now, secret } = deps;

  // Timing: the run started no earlier than the signed server time, so it cannot have taken less than this.
  if (!secret || !run.start) return no("This run has no server start time, so it isn't ranked.");
  if ((await startToken(secret, deps.ownerId, run.start.at)) !== run.start.token) return no("This run's start time didn't check out.");
  if (run.start.at > now) return no("This run's start time is in the future.");
  if (run.timeMs < now - run.start.at - SLACK_MS) return no("This run reached the server too late to be ranked.");

  // Route: every click must be a real link. If Wikipedia can't say, the run is provisional until it can.
  const verdict = await deps.verify(run.steps);
  if (verdict === "bad") return no("Part of this route isn't a link on Wikipedia, so it isn't ranked.");

  const boards = [`${rulesPrefix(run.rules)}pair:${from}|${to}`];
  let daily = false;
  if (run.daily && (run.daily === deps.dayKey(run.start.at) || run.daily === deps.dayKey(now))) {
    const pair = await deps.dailyPair(run.daily);
    if (pair && pair.from === from && pair.to === to) { boards.push(`${rulesPrefix(run.rules)}daily:${run.daily}`); daily = true; }
  }
  return { ranked: true, daily, boards, provisional: verdict === "unknown" };
}
