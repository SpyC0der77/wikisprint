import { capsule, endpoint, json, mutation, number, query, string, table, userId, type QueryServerContext, type ServerContext } from "lakebed/server";
import popular from "../lib/popular.json";
import { pickBudget, type Budget } from "../shared/budget";
import { RACE_CODE_RE, RACE_COUNTDOWN_MS, RACE_MAX_PLAYERS, dailyCandidates, dayKey, isDateKey } from "../shared/daily";
import {
  SLACK_MS, computeDaily as computeDailyWith, finishMessage, judgeRun as judgeRunWith, parseRun, sha256, sign, startToken, toBase64Url,
  verifyRoute as verifyRouteWith, type Judgement, type ParsedRun, type Step,
} from "./judge";

const WIKI_API = "https://en.wikipedia.org/w/api.php";
// Wikimedia asks automated clients to name a contact. Set WIKISPRINT_CONTACT (a URL or address) in .env.lakebed.server.
let userAgent = "wikisprint/1.0 (leaderboard verification)";

// Helpers take the database loosely typed: Lakebed's per-schema types don't survive being passed through a plain
// function signature. Handlers below annotate what they return so the client still gets exact types.
type Ctx = Pick<ServerContext, "env" | "auth"> & { db: any };
// Read-only helpers also run in read-only endpoints, whose context has a read-only database.
type ReadCtx = Pick<QueryServerContext, "env"> & { db: any };

// ---------- small helpers ----------

/** Most runs one sync call takes; the client splits bigger uploads. */
const SYNC_RUNS = 100;
/** Runs kept in the database for a guest. Guests can't upload files, so their full history lives on their device. */
const GUEST_RUNS = 50;
/** Provisional runs (route not yet checked) one sync call checks against Wikipedia; the rest wait for a later sync. */
const PROVISIONAL_CHECKS_PER_SYNC = 3;
const HISTORY_KEY_RE = /^private\/[A-Za-z0-9_-]{8,200}$/;
const DAY_MS = 86_400_000;

const guestName = (userId: string) => `guest-${userId.slice(-4)}`;

/** Lakebed names every default guest "Guest", so guests get a short id-based name to tell them apart. */
function playerName(identity: { userId: string; displayName?: string | null; isGuest?: boolean }) {
  const name = (identity.displayName ?? "").trim().slice(0, 80);
  return !name || (identity.isGuest && name === "Guest") ? guestName(identity.userId) : name;
}

/** Board and race rows saved before guests got distinct names still read "Guest". */
const shownName = (name: string, ownerId: string) => (name === "Guest" ? guestName(ownerId) : name);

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

const verifyRoute = (steps: Step[]) => verifyRouteWith(steps, wiki);

/** The daily pair for a date, using the same seed and one-click filter as the client always has. */
const computeDaily = (date: string) => computeDailyWith(dailyCandidates(date, popular as string[]), wiki);

async function storedDaily(ctx: ReadCtx, date: string) {
  return ctx.db.dailies.withIndex("by_date", (q: any) => q.eq("date", date)).first();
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
  return !existing || timeMs < existing.timeMs || existing.runId === runId;
}

type RaceView = {
  code: string; from: string; to: string; rules: string; startsAt: number | null; isHost: boolean; joined: boolean;
  racers: { name: string; clicks: number; current: string; status: string; finishMs: number | null; host: boolean; me: boolean }[];
};

function useContact(ctx: ReadCtx) {
  const contact = (ctx.env.WIKISPRINT_CONTACT ?? "").trim().slice(0, 200);
  userAgent = contact ? `wikisprint/1.0 (${contact}; leaderboard verification)` : "wikisprint/1.0 (leaderboard verification)";
}

/** Judges a finished run against the server clock, Wikipedia's links, and the stored daily pair. See judge.ts. */
async function judgeRun(ctx: ReadCtx, ownerId: string, run: ParsedRun): Promise<Judgement> {
  useContact(ctx);
  return judgeRunWith(run, {
    ownerId,
    now: Date.now(),
    secret: await readSecret(ctx),
    verify: verifyRoute,
    dailyPair: async (date) => (await storedDaily(ctx, date)) ?? (await computeDaily(date)),
    dayKey,
  });
}

// ---------- write budget ----------

const USAGE_SHARDS = 8;

/** Counts one write toward today's total, and the player toward today's players. Every mutation calls this first. */
async function countWrite(ctx: Ctx, ownerId: string) {
  const date = dayKey();
  // Several rows per day, picked at random, so simultaneous writes rarely wait on the same row.
  const shard = Math.floor(Math.random() * USAGE_SHARDS);
  const row = await ctx.db.usage.withIndex("by_date_shard", (q: any) => q.eq("date", date).eq("shard", shard)).first();
  if (row) await ctx.db.usage.update(row.id, { writes: row.writes + 1 });
  else await ctx.db.usage.insert({ date, shard, writes: 1 });
  if (await ctx.db.seen.withIndex("by_date_owner", (q: any) => q.eq("date", date).eq("ownerId", ownerId)).first()) return;
  await ctx.db.seen.insert({ date, ownerId });
  // A player's first write of the day also clears out a few rows older than the budget looks back.
  const cutoff = dayKey(Date.now() - 3 * DAY_MS);
  for (const old of await ctx.db.seen.withIndex("by_date_owner", (q: any) => q.lt("date", cutoff)).take(20)) await ctx.db.seen.delete(old.id);
  for (const old of await ctx.db.usage.withIndex("by_date_shard", (q: any) => q.lt("date", cutoff)).take(20)) await ctx.db.usage.delete(old.id);
}

/** Reads today's and the two days before's usage and picks a budget level from them (see shared/budget.ts). */
async function readBudget(ctx: ReadCtx): Promise<Budget> {
  const now = Date.now();
  const days = await Promise.all([0, 1, 2].map(async (back) => {
    const date = dayKey(now - back * DAY_MS);
    const shards = await ctx.db.usage.withIndex("by_date_shard", (q: any) => q.eq("date", date)).take(USAGE_SHARDS);
    const players: number = await ctx.db.seen.withIndex("by_date_owner", (q: any) => q.eq("date", date)).count();
    return { writes: shards.reduce((sum: number, row: { writes: number }) => sum + row.writes, 0) as number, players };
  }));
  return pickBudget(days, now);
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
    // A signed-in player's full run history is one private file in object storage (uploaded from their browser);
    // this row points at it. Such players keep no rows in runs.
    histories: table({
      ownerId: userId(),
      key: string(),
      url: string(),
      count: number(),
      savedAt: number(),
    }).index("by_owner", ["ownerId"]),
    // Today's write count, split over a few rows (see countWrite), and who wrote: the budget reads both.
    usage: table({
      date: string(),
      shard: number(),
      writes: number(),
    }).index("by_date_shard", ["date", "shard"]),
    seen: table({
      date: string(),
      ownerId: string(),
    }).index("by_date_owner", ["date", "ownerId"]),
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
      return json({ now, token, budget: await readBudget(ctx) });
    }),
    daily: endpoint({ method: "GET", path: "/api/daily", readOnly: true }, async (ctx, req) => {
      const date = req.query.get("date") ?? "";
      if (!isDateKey(date) || date > dayKey(Date.now() + 14 * 3600_000)) return json({ error: "bad date" }, { status: 400 });
      useContact(ctx);
      const stored = await storedDaily(ctx, date);
      if (stored) return json({ date, from: stored.from, to: stored.to, stored: true });
      const computed = await computeDaily(date);
      if (!computed) return json({ error: "Wikipedia didn't answer." }, { status: 503 });
      return json({ date, ...computed, stored: false });
    }),
    // Judges a run the moment it finishes, without writing. A ranked run gets a finish token, and the client saves it
    // later with other things in one sync call; "urgent" asks for that to be soon, because a board someone can see
    // changes.
    check: endpoint({ method: "POST", path: "/api/check", readOnly: true }, async (ctx, req) => {
      let userId: string;
      try { userId = ctx.auth.requireIdentity().userId; } catch { return json({ error: "no session" }, { status: 401 }); }
      const body = await req.json<{ runId?: unknown; payload?: unknown }>().catch(() => null);
      const runId = body?.runId, payload = body?.payload;
      if (typeof runId !== "string" || runId.length > 80 || typeof payload !== "string" || payload.length > 64_000) return json({ error: "bad run" }, { status: 400 });
      const run = parseRun(payload);
      const budget = await readBudget(ctx);
      if (!run) return json({ ranked: false, reason: "This run couldn't be read.", budget });
      const judged = await judgeRun(ctx, userId, run);
      const secret = await readSecret(ctx);
      if (!judged.ranked || !secret) return json({ ranked: false, reason: judged.reason, budget });
      const finish = await sign(secret, finishMessage(userId, runId, await sha256(payload), judged.boards, judged.provisional));
      const places = [];
      let urgent = false;
      for (const board of judged.boards) {
        const best = await ctx.db.scores.withIndex("by_owner_board", (q) => q.eq("ownerId", userId).eq("board", board)).first();
        const improves = !best || run.timeMs < (best.timeMs as number);
        const faster = await ctx.db.scores.withIndex("by_board_time", (q) => q.eq("board", board).lt("timeMs", run.timeMs)).count();
        const total = (await ctx.db.scores.withIndex("by_board_time", (q) => q.eq("board", board)).count()) + (best ? 0 : 1);
        const rank = faster + 1;
        // Boards show their top 10, and the daily board is the one most people look at.
        if (improves && (rank <= 10 || board.includes("daily:"))) urgent = true;
        places.push({ board, rank: improves ? rank : null, total, improves });
      }
      return json({ ranked: true, provisional: judged.provisional, daily: judged.daily, boards: judged.boards, finish, places, urgent, budget });
    }),
  },
  queries: {
    myData: query(async (ctx) => {
      const { userId } = ctx.auth.requireIdentity();
      const [runs, settings, history] = await Promise.all([
        ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).order("desc").take(500),
        ctx.db.settings.withIndex("by_owner", (q) => q.eq("ownerId", userId)).first(),
        ctx.db.histories.withIndex("by_owner", (q) => q.eq("ownerId", userId)).first(),
      ]);
      return {
        runs: runs.map(({ payload }) => payload),
        settings: settings?.payload ?? null,
        history: history ? { key: history.key, url: history.url, count: history.count } : null,
      };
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
    /**
     * Everything a player's device saves, sent together to spare the deploy's daily writes: runs the server lacks
     * (each with a finish token if it was ranked at its finish), checked-route verdicts, and settings.
     */
    sync: mutation(async (ctx, batch: string) => {
      const identity = ctx.auth.requireIdentity();
      const { userId } = identity;
      if (batch.length > 600_000) throw new Error("Too much to save at once.");
      let data: { runs?: unknown; verdicts?: unknown; settings?: unknown; history?: unknown };
      try { data = JSON.parse(batch); } catch { throw new Error("Invalid sync data."); }
      const items = Array.isArray(data?.runs) ? data.runs as Record<string, unknown>[] : [];
      const verdicts = Array.isArray(data?.verdicts) ? data.verdicts as Record<string, unknown>[] : [];
      if (items.length > SYNC_RUNS || verdicts.length > 200) throw new Error("Too much to save at once.");
      await countWrite(ctx, userId);
      await ensureSecret(ctx);
      const secret = await readSecret(ctx);
      const name = playerName(identity);
      // A new history file replaces the one the device last read, and only that one, so two devices can't overwrite
      // each other's runs: on a conflict the device reads the newer file, merges, and uploads again.
      let fileRow = await ctx.db.histories.withIndex("by_owner", (q) => q.eq("ownerId", userId)).first();
      let historyResult: "ok" | "conflict" | null = null;
      const history = data.history as { key?: unknown; url?: unknown; count?: unknown; replaces?: unknown } | undefined;
      if (history && identity.isSignedIn) {
        const { key, url, count, replaces } = history;
        const valid = typeof key === "string" && HISTORY_KEY_RE.test(key) && typeof url === "string" && url.length <= 600 && /^https?:\/\//.test(url)
          && typeof count === "number" && Number.isFinite(count) && count >= 0 && (replaces === null || typeof replaces === "string");
        if (!valid) historyResult = "conflict";
        else if ((fileRow?.key ?? null) !== replaces) historyResult = "conflict";
        else {
          const values = { key, url, count: Math.round(count), savedAt: Date.now() };
          if (fileRow) await ctx.db.histories.update(fileRow.id, values);
          else fileRow = await ctx.db.histories.insert({ ownerId: userId, ...values });
          historyResult = "ok";
        }
      }
      // Players with a history file keep their runs there; any rows left from before it are now in the file.
      const hasFile = !!fileRow;
      const rows = await ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(500);
      if (hasFile && historyResult === "ok") for (const row of rows) await ctx.db.runs.delete(row.id);
      const byRunId = new Map(hasFile && historyResult === "ok" ? [] : rows.map((row) => [row.runId, row]));
      const kept = hasFile ? [] : rows.map((row) => ({ id: row.id, startedAt: row.startedAt }));
      let saved = 0;
      // Provisional runs whose route still couldn't be checked; the device keeps them and sends them again later.
      const deferred: string[] = [];
      const results: { runId: string; status: "ranked" | "verified" | "unranked" | "posting-failed" }[] = [];
      let provisionalChecks = 0;
      for (const item of items) {
        const { runId, startedAt, payload, finish, boards, provisional } = item ?? {};
        if (typeof runId !== "string" || runId.length > 80) continue;
        if (typeof startedAt !== "number" || !Number.isFinite(startedAt) || typeof payload !== "string" || payload.length > 64_000) continue;
        if (!hasFile && !byRunId.has(runId)) {
          const row = await ctx.db.runs.insert({ ownerId: userId, runId, startedAt, payload });
          byRunId.set(runId, row);
          kept.push({ id: row.id, startedAt });
          saved++;
        }
        // Only a run judged at its finish goes on boards, and only the boards its token names.
        if (!secret || typeof finish !== "string" || !Array.isArray(boards) || boards.length > 4) continue;
        if (!boards.every((board): board is string => typeof board === "string" && board.length <= 700)) continue;
        const isProvisional = provisional === true;
        if ((await sign(secret, finishMessage(userId, runId, await sha256(payload), boards, isProvisional))) !== finish) continue;
        const run = parseRun(payload);
        if (!run) continue;
        // Wikipedia couldn't check this route when the run finished. Check it now; it goes on the boards only if it
        // passes. Each check takes Wikipedia calls from this handler's time budget, so a few per sync at most.
        if (isProvisional) {
          if (provisionalChecks >= PROVISIONAL_CHECKS_PER_SYNC) { deferred.push(runId); continue; }
          provisionalChecks++;
          useContact(ctx);
          const verdict = await verifyRoute(run.steps);
          if (verdict === "unknown") { deferred.push(runId); continue; }
          if (verdict === "bad") {
            results.push({ runId, status: "unranked" });
            continue;
          }
        }
        let posted = false;
        let postingFailed = false;
        for (const board of boards) {
          try {
            if (await recordScore(ctx, userId, name, board, runId, run.timeMs, run.steps.length - 1)) posted = true;
          } catch { postingFailed = true; }
          // The first ranked daily run of a day fixes that day's pair, so it can't shift if Wikipedia changes later.
          const daily = /^(?:[a-z]+\/)?daily:(\d{4}-\d{2}-\d{2})$/.exec(board);
          if (daily && !(await storedDaily(ctx, daily[1]))) await ctx.db.dailies.insert({ date: daily[1], from: run.steps[0].title, to: run.steps[run.steps.length - 1].title });
        }
        results.push({ runId, status: posted ? "ranked" : postingFailed ? "posting-failed" : "verified" });
      }
      // A guest's database copy is a small backup: their newest runs. The full history stays on their device.
      if (kept.length > GUEST_RUNS) {
        kept.sort((a, b) => b.startedAt - a.startedAt);
        for (const old of kept.slice(GUEST_RUNS)) { await ctx.db.runs.delete(old.id); byRunId.forEach((row, runId) => { if (row.id === old.id) byRunId.delete(runId); }); }
      }
      for (const verdict of verdicts) {
        const { runId, broken, at } = verdict ?? {};
        if (typeof runId !== "string" || typeof broken !== "boolean" || typeof at !== "number" || !Number.isFinite(at) || at <= 0) continue;
        // A route that no longer checks out comes off the boards, wherever the run itself is kept.
        if (broken) {
          const scoreRows = await ctx.db.scores.withIndex("by_run", (q) => q.eq("runId", runId)).take(10);
          for (const score of scoreRows) if (score.ownerId === userId) await ctx.db.scores.delete(score.id);
        }
        const row = byRunId.get(runId);
        if (!row) continue;
        try {
          const payload = JSON.parse(row.payload) as { legacy?: boolean; legacyAt?: number };
          if (typeof payload.legacyAt === "number" && payload.legacyAt >= at) continue;
          payload.legacyAt = at;
          if (broken) payload.legacy = true;
          else delete payload.legacy;
          await ctx.db.runs.update(row.id, { payload: JSON.stringify(payload) });
        } catch { /* only ever written by our own client as JSON */ }
      }
      if (typeof data.settings === "string" && data.settings.length <= 64_000) {
        const settingsRows = await ctx.db.settings.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(20);
        if (settingsRows.length) {
          await ctx.db.settings.update(settingsRows[0].id, { payload: data.settings });
          for (const duplicate of settingsRows.slice(1)) await ctx.db.settings.delete(duplicate.id);
        } else {
          await ctx.db.settings.insert({ ownerId: userId, payload: data.settings });
        }
      }
      return { saved, history: historyResult, deferred, results };
    }),
    /** Deletes the player's runs and scores. Returns the history file's key so the browser can delete the file. */
    clearRuns: mutation(async (ctx): Promise<string | null> => {
      const { userId } = ctx.auth.requireIdentity();
      await countWrite(ctx, userId);
      const rows = await ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(500);
      for (const row of rows) await ctx.db.runs.delete(row.id);
      const fileRow = await ctx.db.histories.withIndex("by_owner", (q) => q.eq("ownerId", userId)).first();
      if (fileRow) await ctx.db.histories.delete(fileRow.id);
      const scoreRows = await ctx.db.scores.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(1000);
      for (const score of scoreRows) await ctx.db.scores.delete(score.id);
      return fileRow?.key ?? null;
    }),

    // ---------- races ----------

    createRace: mutation(async (ctx, from: string, to: string, rules: string): Promise<string> => {
      const identity = ctx.auth.requireIdentity();
      await countWrite(ctx, identity.userId);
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
      await countWrite(ctx, identity.userId);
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
      await countWrite(ctx, userId);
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
      await countWrite(ctx, userId);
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
      await countWrite(ctx, userId);
      if (!Number.isFinite(clicks) || clicks < 0 || clicks > 1000 || current.length > 300) return;
      const race = await raceByCode(ctx, code);
      if (!race?.startsAt || Date.now() < race.startsAt) return;
      const racer = await racerFor(ctx, code, userId);
      if (!racer || racer.status !== "racing") return;
      await ctx.db.racers.update(racer.id, { clicks: Math.round(clicks), current });
    }),
    raceFinish: mutation(async (ctx, code: string, outcome: string, payload: string): Promise<{ status: string }> => {
      const { userId } = ctx.auth.requireIdentity();
      await countWrite(ctx, userId);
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
      else if ((await verifyRoute(run.steps)) !== "ok") status = "unverified";
      const finishMs = status === "finished" ? run.timeMs : undefined;
      await ctx.db.racers.update(racer.id, { status, clicks, current: to, ...(finishMs !== undefined ? { finishMs } : {}) });
      return { status };
    }),
  },
});


