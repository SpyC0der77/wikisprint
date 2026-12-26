import { notify } from "./notifications";
import { v } from "convex/values";
import { action, query, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { requirePlayer } from "./identity";
import popular from "../shared/popular.json";
import { dailyCandidates, dayKey, isDateKey } from "../shared/daily";
import {
  computeDaily,
  judgeRun,
  parseRun,
  startToken,
  verifyRoute as verifyRouteWith,
  type Step,
} from "../shared/judge";

async function wiki(params: Record<string, string>): Promise<any | null> {
  try {
    const contact = (process.env.WIKISPRINT_CONTACT ?? "").trim().slice(0, 200);
    const agent = contact
      ? `wikisprint/1.0 (${contact}; leaderboard verification)`
      : "wikisprint/1.0 (leaderboard verification)";
    const response = await fetch(
      `https://en.wikipedia.org/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`,
      { headers: { "User-Agent": agent, "Api-User-Agent": agent } },
    );
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
export const verifyRoute = (steps: Step[]) => verifyRouteWith(steps, wiki);
const pair = (date: string) => computeDaily(dailyCandidates(date, popular as string[]), wiki);
const secret = () => {
  const value = process.env.WIKISPRINT_SECRET;
  return value && value.length >= 16 ? value : null;
};

export const clock = action({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const now = Date.now();
    const key = secret();
    return { now, token: key ? await startToken(key, player.userId, now) : null };
  },
});
export const storedDaily = internalQuery({
  args: { date: v.string() },
  handler: (ctx, { date }) =>
    ctx.db
      .query("dailies")
      .withIndex("by_date", (q) => q.eq("date", date))
      .first(),
});
export const daily = action({
  args: { date: v.string() },
  handler: async (
    ctx,
    { date },
  ): Promise<{ date: string; from: string; to: string; stored: boolean } | { error: string }> => {
    await requirePlayer(ctx);
    if (!isDateKey(date) || date > dayKey(Date.now() + 14 * 3600_000)) return { error: "bad date" };
    const stored = await ctx.runQuery(internal.game.storedDaily, { date });
    if (stored) return { date, from: stored.from, to: stored.to, stored: true };
    const computed = await pair(date);
    return computed ? { date, ...computed, stored: false } : { error: "Wikipedia didn't answer." };
  },
});

export const check = action({
  args: { runId: v.string(), payload: v.string() },
  handler: async (ctx, { runId, payload }): Promise<{
    ranked: boolean;
    provisional?: boolean;
    reason?: string;
    status: "ranked" | "verified" | "pending" | "unranked" | "posting-failed";
    places?: { board: string; rank: number | null; total: number }[];
  }> => {
    const receivedAt = Date.now();
    const player = await requirePlayer(ctx);
    if (!runId || runId.length > 80 || payload.length > 64000)
      return { ranked: false, reason: "Invalid run data.", status: "unranked" };
    const run = parseRun(payload);
    if (!run) return { ranked: false, reason: "This run couldn't be read.", status: "unranked" };
    const judged = await judgeRun(run, {
      ownerId: player.userId,
      now: receivedAt,
      secret: secret(),
      verify: verifyRoute,
      dayKey,
      dailyPair: async (date) => (await ctx.runQuery(internal.game.storedDaily, { date })) ?? (await pair(date)),
    });
    if (!judged.ranked) return { ...judged, status: "unranked" };
    try {
      return await ctx.runMutation(internal.game.record, {
        userId: player.userId,
        name: player.displayName,
        runId,
        payload,
        boards: judged.boards,
        daily: judged.daily,
        provisional: judged.provisional,
      });
    } catch {
      return { ...judged, status: "posting-failed" };
    }
  },
});

export const record = internalMutation({
  args: {
    userId: v.string(),
    name: v.string(),
    runId: v.string(),
    payload: v.string(),
    boards: v.array(v.string()),
    daily: v.boolean(),
    provisional: v.boolean(),
  },
  handler: async (ctx, args) => {
    const run = parseRun(args.payload);
    if (!run) throw new Error("Invalid run");
    const history = await ctx.db
      .query("runs")
      .withIndex("by_owner_run", (q) => q.eq("ownerId", args.userId).eq("runId", args.runId))
      .first();
    if (!history || history.payload !== args.payload) throw new Error("Run ID already used");
    if (args.provisional) {
      if (history.status === "pending") return { ranked: true, provisional: true, status: "pending" as const };
      await ctx.db.patch(history._id, { status: "pending" });
      await ctx.scheduler.runAfter(60000, internal.game.recheck, { ...args, historyId: history._id });
      return { ranked: true, provisional: true, daily: args.daily, boards: args.boards, status: "pending" as const };
    }
    const places = [];
    let posted = false;
    for (const board of args.boards) {
      const best = await ctx.db
        .query("scores")
        .withIndex("by_owner_board", (q) => q.eq("ownerId", args.userId).eq("board", board))
        .first();
      const rows = await ctx.db
        .query("scores")
        .withIndex("by_board_time", (q) => q.eq("board", board))
        .collect();
      const improves = !best || run.timeMs < best.timeMs;
      places.push({
        board,
        rank: improves ? rows.filter((row) => row.timeMs < run.timeMs).length + 1 : null,
        total: rows.length + (best ? 0 : 1),
        improves,
      });
      if (!best) {
        await ctx.db.insert("scores", {
          board,
          ownerId: args.userId,
          name: args.name,
          timeMs: run.timeMs,
          clicks: run.steps.length - 1,
          runId: args.runId,
        });
        posted = true;
      } else if (improves) {
        await ctx.db.patch(best._id, {
          name: args.name,
          timeMs: run.timeMs,
          clicks: run.steps.length - 1,
          runId: args.runId,
        });
        posted = true;
      } else if (best.runId === args.runId) posted = true;
      const match = /^(?:[a-z]+\/)?daily:(\d{4}-\d{2}-\d{2})$/.exec(board);
      if (
        match &&
        !(await ctx.db
          .query("dailies")
          .withIndex("by_date", (q) => q.eq("date", match[1]))
          .first())
      )
        await ctx.db.insert("dailies", {
          date: match[1],
          from: run.steps[0].title,
          to: run.steps[run.steps.length - 1].title,
        });
    }
    const status = posted ? "ranked" as const : "verified" as const;
    await ctx.db.patch(history._id, { status });
    if (history.status === "pending") await notify(ctx, args.userId, "run_verified", "Your pending run was verified.", "/run/" + encodeURIComponent(args.runId));
    return { ranked: true, provisional: false, daily: args.daily, boards: args.boards, places, status };
  },
});
export const markUnranked = internalMutation({
  args: { userId: v.string(), runId: v.string(), payload: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("runs")
      .withIndex("by_owner_run", (q) => q.eq("ownerId", args.userId).eq("runId", args.runId))
      .first();
    if (row && row.payload === args.payload && row.status === "pending") {
      await ctx.db.patch(row._id, { status: "unranked" });
      await notify(ctx, args.userId, "run_unranked", "A pending run could not be verified and is now unranked.", "/run/" + encodeURIComponent(args.runId));
    }
  },
});
export const pendingRun = internalQuery({
  args: { historyId: v.id("runs") },
  handler: async (ctx, { historyId }) => {
    const row = await ctx.db.get(historyId);
    return row?.status === "pending" && !row.legacy ? row : null;
  },
});
export const recheck = internalAction({
  args: {
    historyId: v.id("runs"),
    userId: v.string(),
    name: v.string(),
    runId: v.string(),
    payload: v.string(),
    boards: v.array(v.string()),
    daily: v.boolean(),
    provisional: v.boolean(),
  },
  handler: async (ctx, args) => {
    const row = await ctx.runQuery(internal.game.pendingRun, { historyId: args.historyId });
    if (!row) return;
    const run = parseRun(args.payload);
    if (!run) return;
    const verdict = await verifyRoute(run.steps);
    if (verdict === "unknown") {
      await ctx.scheduler.runAfter(300000, internal.game.recheck, args);
      return;
    }
    if (verdict === "bad") {
      await ctx.runMutation(internal.game.markUnranked, {
        userId: row.ownerId,
        runId: args.runId,
        payload: args.payload,
      });
      return;
    }
    const { historyId, ...record } = args;
    await ctx.runMutation(internal.game.record, { ...record, userId: row.ownerId, provisional: false });
  },
});
export const leaderboard = query({
  args: { board: v.string() },
  handler: async (ctx, { board }) => {
    const { userId } = await requirePlayer(ctx);
    if (!board || board.length > 600) return { entries: [], total: 0, mine: null };
    const rows = await ctx.db
      .query("scores")
      .withIndex("by_board_time", (q) => q.eq("board", board))
      .collect();
    const my = rows.find((row) => row.ownerId === userId);
    const total = rows.length;
    const rank = my ? rows.filter((row) => row.timeMs < my.timeMs).length + 1 : 0;
    const mine = my
      ? { rank, total, timeMs: my.timeMs, beatenPct: Math.round(((total - rank) / total) * 100) }
      : null;
    const entries = await Promise.all(
      rows.slice(0, 10).map(async (row) => {
        const profile = await ctx.db
          .query("profiles")
          .withIndex("by_owner", (q) => q.eq("ownerId", row.ownerId))
          .first();
        return {
          name: profile?.name ?? (row.name === "Guest" ? `guest-${row.ownerId.slice(-4)}` : row.name),
          profileKey: profile?.key ?? null,
          timeMs: row.timeMs,
          clicks: row.clicks,
          mine: row.ownerId === userId,
        };
      }),
    );
    return { entries, total, mine };
  },
});
