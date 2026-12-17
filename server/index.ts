import { capsule, endpoint, json, mutation, number, query, string, table, userId, type QueryServerContext, type ServerContext } from "lakebed/server";
import popular from "../lib/popular.json";
import { RACE_CODE_RE, RACE_COUNTDOWN_MS, RACE_MAX_PLAYERS, dailyCandidates, dayKey } from "../shared/daily";

/** How far a claimed time may undercut the server's own clock (network latency both ways, plus margin). */
const SLACK_MS = 2500;
/** Verified runs longer than this are saved but not ranked: checking them would take too many Wikipedia calls. */
const MAX_VERIFIED_CLICKS = 120;
const WIKI_API = "https://en.wikipedia.org/w/api.php";
// Wikimedia asks automated clients to name a contact. Set WIKISPRINT_CONTACT (a URL or address) in .env.lakebed.server.
let userAgent = "wikisprint/1.0 (leaderboard verification)";

// via: the link text clicked, when it redirected to a different title. back: a browser-back step, not a link click.
type Step = { title: string; via?: string; back?: boolean };
type ParsedRun = { outcome: string; timeMs: number; steps: Step[]; daily?: string; rules: string; start?: { at: number; token: string } };
// Helpers take the database loosely typed: Lakebed's per-schema types don't survive being passed through a plain
// function signature. Handlers below annotate what they return so the client still gets exact types.
type Ctx = Pick<ServerContext, "env" | "auth"> & { db: any };
// Read-only helpers also run in read-only endpoints, whose context has a read-only database.
type ReadCtx = Pick<QueryServerContext, "env"> & { db: any };

// ---------- small helpers ----------

function parseRun(payload: string): ParsedRun | null {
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

/** Most runs importRuns takes per call; the client splits bigger uploads. */
const IMPORT_BATCH = 100;

const rulesPrefix = (rules: string) => (rules === "classic" ? "" : `${rules}/`);

const guestName = (userId: string) => `guest-${userId.slice(-4)}`;

/** Lakebed names every default guest "Guest", so guests get a short id-based name to tell them apart. */
function playerName(identity: { userId: string; displayName?: string | null; isGuest?: boolean }) {
  const name = (identity.displayName ?? "").trim().slice(0, 80);
  return !name || (identity.isGuest && name === "Guest") ? guestName(identity.userId) : name;
}

/** Board and race rows saved before guests got distinct names still read "Guest". */
const shownName = (name: string, ownerId: string) => (name === "Guest" ? guestName(ownerId) : name);

function toBase64Url(bytes: ArrayBuffer) {
  let text = "";
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function readSecret(ctx: ReadCtx): Promise<string | null> {
  const fromEnv = ctx.env.WIKISPRINT_SECRET;
  if (typeof fromEnv === "string" && fromEnv.length >= 16) return fromEnv;
  const row = await ctx.db.secrets.withIndex("by_name", (q: any) => q.eq("name", "start-token")).first();
  return row?.value ?? null;
}

async function ensureSecret(ctx: Ctx) {
  if (await readSecret(ctx)) return;
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  await ctx.db.secrets.insert({ name: "start-token", value: toBase64Url(bytes.buffer) });
}

async function sign(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

/** A start token signs the server time a run began, for one player. A run can never claim to be faster than that clock. */
async function startToken(secret: string, userId: string, at: number) {
  return sign(secret, `start|${userId}|${at}`);
}

// Capsule server code has no timers, so there is no per-request timeout here; the handler's own time budget bounds it.
async function wiki(params: Record<string, string>): Promise<any | null> {
  try {
    const query = new URLSearchParams({ format: "json", formatversion: "2", ...params });
    const response = await fetch(`${WIKI_API}?${query}`, { headers: { "User-Agent": userAgent, "Api-User-Agent": userAgent } });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/** Maps every title Wikipedia normalized or followed a redirect for to the title it landed on. */
function resolver(data: any) {
  const map = new Map<string, string>();
  for (const entry of data?.query?.normalized ?? []) map.set(entry.from, entry.to);
  for (const entry of data?.query?.redirects ?? []) map.set(entry.from, entry.to);
  return (title: string) => { let current = title; for (let i = 0; i < 4 && map.has(current); i++) current = map.get(current)!; return current; };
}

type Verdict = "ok" | "bad" | "unknown";

/**
 * Checks that each step of a route is a real link on the page before it, using Wikipedia's link table.
 * "unknown" means Wikipedia could not be asked (timeout, outage). That is the server's problem, never the
 * player's, so callers rank such runs rather than punish them.
 */
async function verifyRoute(steps: Step[]): Promise<Verdict> {
  if (steps.length < 2) return "bad";
  if (steps.length - 1 > MAX_VERIFIED_CLICKS) return "bad";
  // 1. A step reached through a redirect stores the link it clicked (via) and the article it landed on (title).
  const vias = [...new Set(steps.slice(1).filter((step) => step.via && !step.back).map((step) => step.via!))];
  for (let i = 0; i < vias.length; i += 50) {
    const data = await wiki({ action: "query", titles: vias.slice(i, i + 50).join("|"), redirects: "1" });
    if (!data) return "unknown";
    const resolve = resolver(data);
    for (const step of steps.slice(1)) if (step.via && vias.slice(i, i + 50).includes(step.via) && resolve(step.via) !== step.title) return "bad";
  }
  // A back step returns to a page already visited, so it needs no link.
  const seen = new Set<string>([steps[0].title]);
  for (const step of steps.slice(1)) {
    if (step.back && !seen.has(step.title)) return "bad";
    seen.add(step.title);
  }
  // 2. Each page must link to the next step's link text, in chunks of at most 50 titles per side.
  const pairs = steps.slice(0, -1).flatMap((step, i) => (steps[i + 1].back ? [] : [{ source: step.title, link: steps[i + 1].via ?? steps[i + 1].title }]));
  for (let i = 0; i < pairs.length; i += 40) {
    const chunk = pairs.slice(i, i + 40);
    const sources = [...new Set(chunk.map((pair) => pair.source))];
    const links = [...new Set(chunk.map((pair) => pair.link))];
    const data = await wiki({ action: "query", prop: "links", titles: sources.join("|"), pltitles: links.join("|"), pllimit: "max", redirects: "1" });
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

/** The daily pair for a date, using the same seed and one-click filter as the client always has. */
async function computeDaily(date: string): Promise<{ from: string; to: string } | null> {
  for (const [from, to] of dailyCandidates(date, popular as string[])) {
    const names = await wiki({ action: "query", titles: `${from}|${to}`, redirects: "1" });
    if (!names) return null;
    const resolve = resolver(names);
    const F = resolve(from), T = resolve(to);
    const missing = (names.query?.pages ?? []).some((page: { missing?: boolean }) => page.missing);
    if (missing || F === T) continue;
    const links = await wiki({ action: "query", prop: "links", titles: F, pltitles: T, pllimit: "max" });
    if (!links) return null;
    if ((links.query?.pages?.[0]?.links ?? []).length > 0) continue;
    return { from: F, to: T };
  }
  return null;
}

async function storedDaily(ctx: ReadCtx, date: string) {
  return ctx.db.dailies.withIndex("by_date", (q: any) => q.eq("date", date)).first();
}

/** Returns the day's pair, computing and storing it the first time a run needs it, so it never shifts later. */
async function ensureDaily(ctx: Ctx, date: string) {
  const existing = await storedDaily(ctx, date);
  if (existing) return existing;
  const computed = await computeDaily(date);
  if (!computed) return null;
  await ctx.db.dailies.insert({ date, from: computed.from, to: computed.to });
  return { date, ...computed };
}

async function recordScore(ctx: Ctx, ownerId: string, name: string, board: string, runId: string, timeMs: number, clicks: number) {
  const existing = await ctx.db.scores.withIndex("by_owner_board", (q: any) => q.eq("ownerId", ownerId).eq("board", board)).first();
  if (!existing) {
    await ctx.db.scores.insert({ board, ownerId, name, timeMs, clicks, runId });
  } else if (timeMs < existing.timeMs) {
    await ctx.db.scores.update(existing.id, { timeMs, clicks, runId, name });
  } else if (existing.name !== name) {
    await ctx.db.scores.update(existing.id, { name });
  }
}

type Ranking = { ranked: boolean; reason?: string; daily?: boolean };
type RaceView = {
  code: string; from: string; to: string; rules: string; startsAt: number | null; isHost: boolean; joined: boolean;
  racers: { name: string; clicks: number; current: string; status: string; finishMs: number | null; host: boolean; me: boolean }[];
};

/** Decides whether a finished run goes on the boards, and which ones. Never throws. */
function useContact(ctx: ReadCtx) {
  const contact = (ctx.env.WIKISPRINT_CONTACT ?? "").trim().slice(0, 200);
  userAgent = contact ? `wikisprint/1.0 (${contact}; leaderboard verification)` : "wikisprint/1.0 (leaderboard verification)";
}

async function rankRun(ctx: Ctx, ownerId: string, name: string, runId: string, run: ParsedRun): Promise<Ranking> {
  useContact(ctx);
  if (run.outcome !== "finished" || run.steps.length < 2) return { ranked: false, reason: "Only finished runs are ranked." };
  const from = run.steps[0].title, to = run.steps[run.steps.length - 1].title;
  if (from === to) return { ranked: false, reason: "Start and target are the same." };
  const now = Date.now();

  // Timing: the run started no earlier than the signed server time, so it cannot have taken less than this.
  const secret = await readSecret(ctx);
  if (!secret || !run.start) return { ranked: false, reason: "This run has no server start time, so it isn't ranked." };
  if ((await startToken(secret, ownerId, run.start.at)) !== run.start.token) return { ranked: false, reason: "This run's start time didn't check out." };
  if (run.start.at > now) return { ranked: false, reason: "This run's start time is in the future." };
  if (run.timeMs < now - run.start.at - SLACK_MS) return { ranked: false, reason: "This run reached the server too late to be ranked." };

  // Route: every click must be a real link.
  const verdict = await verifyRoute(run.steps);
  if (verdict === "bad") return { ranked: false, reason: "Part of this route isn't a link on Wikipedia, so it isn't ranked." };

  const boards = [`${rulesPrefix(run.rules)}pair:${from}|${to}`];
  let daily = false;
  if (run.daily && (run.daily === dayKey(run.start.at) || run.daily === dayKey(now))) {
    const pair = await ensureDaily(ctx, run.daily);
    if (pair && pair.from === from && pair.to === to) { boards.push(`${rulesPrefix(run.rules)}daily:${run.daily}`); daily = true; }
  }
  for (const board of boards) {
    try { await recordScore(ctx, ownerId, name, board, runId, run.timeMs, run.steps.length - 1); } catch { /* the run itself is saved; the board entry is best effort */ }
  }
  return { ranked: true, daily };
}

function newRaceCode() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
}

async function raceByCode(ctx: Ctx, code: string) {
  if (!RACE_CODE_RE.test(code)) return null;
  return ctx.db.races.withIndex("by_code", (q: any) => q.eq("code", code)).first();
}

async function racerFor(ctx: Ctx, code: string, ownerId: string) {
  return ctx.db.racers.withIndex("by_code_owner", (q: any) => q.eq("code", code).eq("ownerId", ownerId)).first();
}

async function deleteRace(ctx: Ctx, race: { id: string; code: string }) {
  const racers = await ctx.db.racers.withIndex("by_code", (q: any) => q.eq("code", race.code)).take(RACE_MAX_PLAYERS * 2);
  for (const racer of racers) await ctx.db.racers.delete(racer.id);
  await ctx.db.races.delete(race.id);
}

export default capsule({
  name: "wikisprint",
  favicon: "favicon.svg",
  auth: {
    requireSignIn: false,
    onGuestUpgrade: async (ctx, { guestUserId, userId }) => {
      const guestPrefs = await ctx.db.settings.withIndex("by_owner", (q) => q.eq("ownerId", guestUserId)).first();
      if (guestPrefs) {
        const accountPrefs = await ctx.db.settings.withIndex("by_owner", (q) => q.eq("ownerId", userId)).first();
        if (accountPrefs) await ctx.db.settings.delete(accountPrefs.id);
      }
      const guestScores = await ctx.db.scores.withIndex("by_owner", (q) => q.eq("ownerId", guestUserId)).take(1000);
      for (const guestScore of guestScores) {
        const accountScore = await ctx.db.scores.withIndex("by_owner_board", (q) => q.eq("ownerId", userId).eq("board", guestScore.board)).first();
        if (!accountScore) continue;
        if (guestScore.timeMs < accountScore.timeMs) {
          await ctx.db.scores.update(accountScore.id, { timeMs: guestScore.timeMs, clicks: guestScore.clicks, runId: guestScore.runId, name: guestScore.name });
        }
        await ctx.db.scores.delete(guestScore.id);
      }
    },
  },
  schema: {
    runs: table({
      ownerId: userId(),
      runId: string(),
      startedAt: number(),
      payload: string(),
    }).index("by_owner", ["ownerId"]),
    settings: table({
      ownerId: userId(),
      payload: string(),
    }).index("by_owner", ["ownerId"]),
    scores: table({
      board: string(),
      ownerId: userId(),
      name: string(),
      timeMs: number(),
      clicks: number(),
      runId: string(),
    })
      .index("by_board_time", ["board", "timeMs"])
      .index("by_owner_board", ["ownerId", "board"])
      .index("by_owner", ["ownerId"])
      .index("by_run", ["runId"]),
    secrets: table({
      name: string(),
      value: string(),
    }).index("by_name", ["name"]),
    dailies: table({
      date: string(),
      from: string(),
      to: string(),
    }).index("by_date", ["date"]),
    races: table({
      code: string(),
      hostId: userId(),
      from: string(),
      to: string(),
      rules: string(),
      madeAt: number(),
      startsAt: number().optional(),
    }).index("by_code", ["code"]),
    racers: table({
      code: string(),
      ownerId: userId(),
      name: string(),
      joinedAt: number(),
      clicks: number().default(0),
      current: string().default(""),
      // "racing" until done; then "finished", "quit", or "unverified" (finished, but the time or route didn't check out).
      status: string().default("racing"),
      finishMs: number().optional(),
    })
      .index("by_code", ["code"])
      .index("by_code_owner", ["code", "ownerId"]),
  },
  endpoints: {
    // Read-only, so it costs a request but no mutation quota. Gives clients the server clock (for race countdowns)
    // and a signed start time for a run about to begin.
    clock: endpoint({ method: "GET", path: "/api/clock", readOnly: true }, async (ctx) => {
      const now = Date.now();
      let token: string | null = null;
      try {
        const { userId } = ctx.auth.requireIdentity();
        const secret = await readSecret(ctx);
        if (secret) token = await startToken(secret, userId, now);
      } catch { /* no session: clock only */ }
      return json({ now, token });
    }),
    daily: endpoint({ method: "GET", path: "/api/daily", readOnly: true }, async (ctx, req) => {
      const date = req.query.get("date") ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > dayKey(Date.now() + 14 * 3600_000)) return json({ error: "bad date" }, { status: 400 });
      useContact(ctx);
      const stored = await storedDaily(ctx, date);
      if (stored) return json({ date, from: stored.from, to: stored.to, stored: true });
      const computed = await computeDaily(date);
      if (!computed) return json({ error: "Wikipedia didn't answer." }, { status: 503 });
      return json({ date, ...computed, stored: false });
    }),
  },
  queries: {
    myData: query(async (ctx) => {
      const { userId } = ctx.auth.requireIdentity();
      const [runs, settings] = await Promise.all([
        ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).order("desc").take(500),
        ctx.db.settings.withIndex("by_owner", (q) => q.eq("ownerId", userId)).first(),
      ]);
      return { runs: runs.map(({ payload }) => payload), settings: settings?.payload ?? null };
    }),
    leaderboard: query(async (ctx, board: string) => {
      const { userId } = ctx.auth.requireIdentity();
      if (!board || board.length > 600) return { entries: [], total: 0, mine: null };
      const rows = await ctx.db.scores.withIndex("by_board_time", (q) => q.eq("board", board)).order("asc").take(10);
      const mineRow = await ctx.db.scores.withIndex("by_owner_board", (q) => q.eq("ownerId", userId).eq("board", board)).first();
      const total = await ctx.db.scores.withIndex("by_board_time", (q) => q.eq("board", board)).count();
      let mine = null as null | { rank: number; total: number; timeMs: number; beatenPct: number };
      if (mineRow) {
        const faster = await ctx.db.scores.withIndex("by_board_time", (q) => q.eq("board", board).lt("timeMs", mineRow.timeMs)).count();
        const rank = faster + 1;
        mine = { rank, total, timeMs: mineRow.timeMs, beatenPct: total > 0 ? Math.round(((total - rank) / total) * 100) : 0 };
      }
      return { entries: rows.map((row) => ({ name: shownName(row.name, row.ownerId), timeMs: row.timeMs, clicks: row.clicks, mine: row.ownerId === userId })), total, mine };
    }),
    race: query(async (ctx, code: string): Promise<RaceView | null> => {
      const { userId } = ctx.auth.requireIdentity();
      const race = await raceByCode(ctx, code);
      if (!race) return null;
      const racers = await ctx.db.racers.withIndex("by_code", (q) => q.eq("code", code)).take(RACE_MAX_PLAYERS);
      return {
        code: race.code,
        from: race.from,
        to: race.to,
        rules: race.rules,
        startsAt: race.startsAt ?? null,
        isHost: race.hostId === userId,
        joined: racers.some((racer) => racer.ownerId === userId),
        racers: racers.map((racer) => ({
          name: shownName(racer.name, racer.ownerId),
          clicks: racer.clicks,
          current: racer.current,
          status: racer.status,
          finishMs: racer.finishMs ?? null,
          host: racer.ownerId === race.hostId,
          me: racer.ownerId === userId,
        })),
      };
    }),
  },
  mutations: {
    saveRun: mutation(async (ctx, runId: string, startedAt: number, payload: string): Promise<Ranking | null> => {
      const identity = ctx.auth.requireIdentity();
      const { userId } = identity;
      if (runId.length > 80 || payload.length > 64_000 || !Number.isFinite(startedAt)) throw new Error("Invalid run data.");
      await ensureSecret(ctx);
      const rows = await ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(500);
      if (rows.some((row) => row.runId === runId)) return null;
      if (rows.length >= 500) await ctx.db.runs.delete(rows.at(-1)!.id);
      await ctx.db.runs.insert({ ownerId: userId, runId, startedAt, payload });
      const run = parseRun(payload);
      if (!run || run.outcome !== "finished") return null;
      return rankRun(ctx, userId, playerName(identity), runId, run);
    }),
    /** Uploads runs saved on this device that the server doesn't have, in one write. Imported runs are never ranked. */
    importRuns: mutation(async (ctx, batch: string): Promise<number> => {
      const { userId } = ctx.auth.requireIdentity();
      if (batch.length > 512_000) throw new Error("Too many runs at once.");
      let items: unknown;
      try { items = JSON.parse(batch); } catch { throw new Error("Invalid run data."); }
      if (!Array.isArray(items) || items.length > IMPORT_BATCH) throw new Error("Invalid run data.");
      const rows = await ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(500);
      const have = new Set(rows.map((row) => row.runId));
      const kept = rows.map((row) => ({ id: row.id, startedAt: row.startedAt }));
      let added = 0;
      for (const item of items as { runId?: unknown; startedAt?: unknown; payload?: unknown }[]) {
        const { runId, startedAt, payload } = item ?? {};
        if (typeof runId !== "string" || runId.length > 80 || have.has(runId)) continue;
        if (typeof startedAt !== "number" || !Number.isFinite(startedAt) || typeof payload !== "string" || payload.length > 64_000) continue;
        have.add(runId);
        const row = await ctx.db.runs.insert({ ownerId: userId, runId, startedAt, payload });
        kept.push({ id: row.id, startedAt });
        added++;
      }
      // Keep the newest 500, as saveRun does.
      if (kept.length > 500) {
        kept.sort((a, b) => b.startedAt - a.startedAt);
        for (const old of kept.slice(500)) await ctx.db.runs.delete(old.id);
      }
      return added;
    }),
    setRunLegacy: mutation(async (ctx, runId: string, broken: boolean, at: number) => {
      const { userId } = ctx.auth.requireIdentity();
      if (runId.length > 80 || !Number.isFinite(at) || at <= 0) throw new Error("Invalid run data.");
      const rows = await ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(500);
      const row = rows.find((candidate) => candidate.runId === runId);
      if (!row) return;
      try {
        const payload = JSON.parse(row.payload) as { legacy?: boolean; legacyAt?: number };
        if (typeof payload.legacyAt === "number" && payload.legacyAt >= at) return;
        payload.legacyAt = at;
        if (broken) payload.legacy = true;
        else delete payload.legacy;
        await ctx.db.runs.update(row.id, { payload: JSON.stringify(payload) });
        if (broken) {
          const scoreRows = await ctx.db.scores.withIndex("by_run", (q) => q.eq("runId", runId)).take(10);
          for (const score of scoreRows) await ctx.db.scores.delete(score.id);
        }
      } catch { /* only ever written by our own client as JSON */ }
    }),
    saveSettings: mutation(async (ctx, payload: string) => {
      const { userId } = ctx.auth.requireIdentity();
      if (payload.length > 64_000) throw new Error("Settings are too large.");
      const rows = await ctx.db.settings.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(20);
      if (rows.length) {
        await ctx.db.settings.update(rows[0].id, { payload });
        for (const duplicate of rows.slice(1)) await ctx.db.settings.delete(duplicate.id);
      } else {
        await ctx.db.settings.insert({ ownerId: userId, payload });
      }
    }),
    clearRuns: mutation(async (ctx) => {
      const { userId } = ctx.auth.requireIdentity();
      const rows = await ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(500);
      for (const row of rows) await ctx.db.runs.delete(row.id);
      const scoreRows = await ctx.db.scores.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(1000);
      for (const score of scoreRows) await ctx.db.scores.delete(score.id);
    }),

    // ---------- races ----------

    createRace: mutation(async (ctx, from: string, to: string, rules: string): Promise<string> => {
      const identity = ctx.auth.requireIdentity();
      from = from.trim(); to = to.trim();
      if (!from || !to || from.length > 300 || to.length > 300 || from === to) throw new Error("Choose two different articles.");
      if (rules !== "classic" && rules !== "nofind" && rules !== "links") throw new Error("Unknown mode.");
      const now = Date.now();
      // Races are throwaway: clear out a few from more than a day ago so they never pile up in storage.
      const stale = await ctx.db.races.withIndex("by_creation").take(10);
      for (const race of stale) if (race.madeAt < now - 86_400_000) await deleteRace(ctx, race);
      let code = newRaceCode();
      for (let i = 0; i < 4 && (await raceByCode(ctx, code)); i++) code = newRaceCode();
      await ctx.db.races.insert({ code, hostId: identity.userId, from, to, rules, madeAt: now });
      await ctx.db.racers.insert({ code, ownerId: identity.userId, name: playerName(identity), joinedAt: now });
      return code;
    }),
    joinRace: mutation(async (ctx, code: string) => {
      const identity = ctx.auth.requireIdentity();
      const race = await raceByCode(ctx, code);
      if (!race) throw new Error("That race doesn't exist.");
      if (await racerFor(ctx, code, identity.userId)) return;
      if (race.startsAt) throw new Error("That race has already started.");
      const racers = await ctx.db.racers.withIndex("by_code", (q) => q.eq("code", code)).take(RACE_MAX_PLAYERS);
      if (racers.length >= RACE_MAX_PLAYERS) throw new Error(`Races hold ${RACE_MAX_PLAYERS} players.`);
      await ctx.db.racers.insert({ code, ownerId: identity.userId, name: playerName(identity), joinedAt: Date.now() });
    }),
    leaveRace: mutation(async (ctx, code: string) => {
      const { userId } = ctx.auth.requireIdentity();
      const race = await raceByCode(ctx, code);
      if (!race) return;
      const racer = await racerFor(ctx, code, userId);
      if (!racer) return;
      if (race.startsAt) {
        if (racer.status === "racing") await ctx.db.racers.update(racer.id, { status: "quit" });
        return;
      }
      if (race.hostId === userId) await deleteRace(ctx, race);
      else await ctx.db.racers.delete(racer.id);
    }),
    startRace: mutation(async (ctx, code: string): Promise<number> => {
      const { userId } = ctx.auth.requireIdentity();
      const race = await raceByCode(ctx, code);
      if (!race) throw new Error("That race doesn't exist.");
      if (race.hostId !== userId) throw new Error("Only the host can start the race.");
      if (race.startsAt) return race.startsAt;
      const startsAt = Date.now() + RACE_COUNTDOWN_MS;
      await ctx.db.races.update(race.id, { startsAt });
      return startsAt;
    }),
    raceProgress: mutation(async (ctx, code: string, clicks: number, current: string) => {
      const { userId } = ctx.auth.requireIdentity();
      if (!Number.isFinite(clicks) || clicks < 0 || clicks > 1000 || current.length > 300) return;
      const race = await raceByCode(ctx, code);
      if (!race?.startsAt || Date.now() < race.startsAt) return;
      const racer = await racerFor(ctx, code, userId);
      if (!racer || racer.status !== "racing") return;
      await ctx.db.racers.update(racer.id, { clicks: Math.round(clicks), current });
    }),
    raceFinish: mutation(async (ctx, code: string, outcome: string, payload: string): Promise<{ status: string }> => {
      const { userId } = ctx.auth.requireIdentity();
      if (payload.length > 64_000) throw new Error("Invalid run data.");
      const race = await raceByCode(ctx, code);
      if (!race?.startsAt) return { status: "racing" };
      const racer = await racerFor(ctx, code, userId);
      if (!racer || racer.status !== "racing") return { status: racer?.status ?? "racing" };
      const run = parseRun(payload);
      if (outcome !== "finished" || !run || run.steps.length < 2) {
        await ctx.db.racers.update(racer.id, { status: "quit", clicks: run ? run.steps.length - 1 : racer.clicks });
        return { status: "quit" };
      }
      useContact(ctx);
      const now = Date.now();
      const from = run.steps[0].title, to = run.steps[run.steps.length - 1].title;
      const clicks = run.steps.length - 1;
      let status = "finished";
      if (from !== race.from || to !== race.to) status = "unverified";
      else if (run.timeMs < now - race.startsAt - SLACK_MS) status = "unverified";
      else if ((await verifyRoute(run.steps)) === "bad") status = "unverified";
      const finishMs = status === "finished" ? run.timeMs : undefined;
      await ctx.db.racers.update(racer.id, { status, clicks, current: to, ...(finishMs !== undefined ? { finishMs } : {}) });
      return { status };
    }),
  },
});


