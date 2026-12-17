import { capsule, mutation, number, query, string, table, userId, type ServerContext } from "lakebed/server";

type FinishedScore = { boards: string[]; timeMs: number; clicks: number };

function finishedScore(payload: string): FinishedScore | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const data = parsed as { outcome?: unknown; timeMs?: unknown; steps?: unknown; daily?: unknown; rules?: unknown };
  if (data.outcome !== "finished") return null;
  const timeMsValue = data.timeMs;
  if (typeof timeMsValue !== "number" || !Number.isFinite(timeMsValue) || timeMsValue <= 0 || timeMsValue > 86_400_000) return null;
  const steps = data.steps;
  if (!Array.isArray(steps) || steps.length < 2 || steps.length > 1000) return null;
  const titles: string[] = [];
  for (const step of steps) {
    if (!step || typeof step !== "object") return null;
    const title = (step as { title?: unknown }).title;
    if (typeof title !== "string" || title.length === 0 || title.length > 300) return null;
    titles.push(title);
  }
  const from = titles[0]!;
  const to = titles[titles.length - 1]!;
  if (from === to) return null;
  // Classic keeps the original board keys; other modes are prefixed so their times never mix.
  const prefix = data.rules === "nofind" || data.rules === "links" ? `${data.rules}/` : "";
  const boards = [`${prefix}pair:${from}|${to}`];
  if (typeof data.daily === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.daily)) boards.push(`${prefix}daily:${data.daily}`);
  return { boards, timeMs: Math.round(timeMsValue), clicks: titles.length - 1 };
}

async function recordScore(ctx: ServerContext, ownerId: string, name: string, board: string, runId: string, timeMs: number, clicks: number) {
  const existing = await ctx.db.scores.withIndex("by_owner_board", (q) => q.eq("ownerId", ownerId).eq("board", board)).first();
  if (!existing) {
    await ctx.db.scores.insert({ board, ownerId, name, timeMs, clicks, runId });
  } else if (timeMs < existing.timeMs) {
    await ctx.db.scores.update(existing.id, { timeMs, clicks, runId, name });
  } else if (existing.name !== name) {
    await ctx.db.scores.update(existing.id, { name });
  }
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
      return { entries: rows.map((row) => ({ name: row.name, timeMs: row.timeMs, clicks: row.clicks, mine: row.ownerId === userId })), total, mine };
    }),
  },
  mutations: {
    saveRun: mutation(async (ctx, runId: string, startedAt: number, payload: string) => {
      const { userId, displayName } = ctx.auth.requireIdentity();
      if (runId.length > 80 || payload.length > 64_000 || !Number.isFinite(startedAt)) throw new Error("Invalid run data.");
      const rows = await ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(500);
      if (rows.some((row) => row.runId === runId)) return;
      if (rows.length >= 500) await ctx.db.runs.delete(rows.at(-1)!.id);
      await ctx.db.runs.insert({ ownerId: userId, runId, startedAt, payload });
      const scored = finishedScore(payload);
      if (scored) {
        const name = (displayName ?? "").trim().slice(0, 80) || "guest";
        for (const board of scored.boards) {
          try { await recordScore(ctx, userId, name, board, runId, scored.timeMs, scored.clicks); } catch { /* the run itself is saved; the board entry is best-effort */ }
        }
      }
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
  },
});
