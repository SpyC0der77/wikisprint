import { notify } from "./notifications";
import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { requirePlayer } from "./identity";

// Issue the transfer while the browser still owns the anonymous session.
export const beginUpgrade = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    if (player.isSignedIn) throw new Error("Already signed in.");
    const previous = await ctx.db
      .query("guestTransfers")
      .withIndex("by_owner", (q) => q.eq("ownerId", player.userId))
      .first();
    const token = crypto.randomUUID();
    const data = { token, ownerId: player.userId, expiresAt: Date.now() + 15 * 60_000 };
    if (previous) await ctx.db.replace(previous._id, data);
    else await ctx.db.insert("guestTransfers", data);
    return token;
  },
});

export const finishUpgrade = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const player = await requirePlayer(ctx);
    if (!player.isSignedIn) throw new Error("Sign in required.");
    const ticket = await ctx.db
      .query("guestTransfers")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (!ticket) return;
    await ctx.db.delete(ticket._id);
    if (ticket.expiresAt < Date.now() || ticket.ownerId === player.userId) return;
    const guestRuns = await ctx.db
      .query("runs")
      .withIndex("by_owner_run", (q) => q.eq("ownerId", ticket.ownerId))
      .collect();
    for (const row of guestRuns) {
      const existing = await ctx.db
        .query("runs")
        .withIndex("by_owner_run", (q) => q.eq("ownerId", player.userId).eq("runId", row.runId))
        .first();
      if (existing) await ctx.db.delete(row._id);
      else await ctx.db.patch(row._id, { ownerId: player.userId });
    }
    for (const notification of await ctx.db.query("notifications").withIndex("by_owner", q => q.eq("ownerId", ticket.ownerId)).collect())
      await ctx.db.patch(notification._id, { ownerId: player.userId });
    const scores = await ctx.db
      .query("scores")
      .withIndex("by_owner", (q) => q.eq("ownerId", ticket.ownerId))
      .collect();
    for (const score of scores) {
      const best = await ctx.db
        .query("scores")
        .withIndex("by_owner_board", (q) => q.eq("ownerId", player.userId).eq("board", score.board))
        .first();
      if (best && best.timeMs <= score.timeMs) await ctx.db.delete(score._id);
      else {
        if (best) await ctx.db.delete(best._id);
        await ctx.db.patch(score._id, { ownerId: player.userId, name: player.displayName });
      }
    }
    const guest = await ctx.db
      .query("historySettings")
      .withIndex("by_owner", (q) => q.eq("ownerId", ticket.ownerId))
      .first();
    if (guest) {
      const current = await ctx.db
        .query("historySettings")
        .withIndex("by_owner", (q) => q.eq("ownerId", player.userId))
        .first();
      if (current) await ctx.db.delete(guest._id);
      else await ctx.db.patch(guest._id, { ownerId: player.userId });
    }
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const { userId } = await requirePlayer(ctx);
    const runs = await ctx.db
      .query("runs")
      .withIndex("by_owner_run", (q) => q.eq("ownerId", userId))
      .collect();
    const settings = await ctx.db
      .query("historySettings")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .first();
    return { runs, settings: settings?.payload ?? null };
  },
});
export const saveRun = mutation({
  args: { runId: v.string(), payload: v.string(), startedAt: v.number(), status: v.string() },
  handler: async (ctx, args) => {
    const { userId } = await requirePlayer(ctx);
    if (!args.runId || args.runId.length > 80 || args.payload.length > 64000) throw new Error("Invalid run data");
    const row = await ctx.db
      .query("runs")
      .withIndex("by_owner_run", (q) => q.eq("ownerId", userId).eq("runId", args.runId))
      .first();
    if (row) {
      if (row.payload !== args.payload) throw new Error("Run ID already used");
      if ((!row.status || row.status === "unknown") && ["unranked", "posting-failed"].includes(args.status)) {
        await ctx.db.patch(row._id, { status: args.status });
      }
    } else if (args.status === "unknown") await ctx.db.insert("runs", { ownerId: userId, ...args });
  },
});
export const verdict = mutation({
  args: { runId: v.string(), broken: v.boolean(), at: v.number() },
  handler: async (ctx, { runId, broken, at }) => {
    const { userId } = await requirePlayer(ctx);
    const row = await ctx.db
      .query("runs")
      .withIndex("by_owner_run", (q) => q.eq("ownerId", userId).eq("runId", runId))
      .first();
    if (!row || (row.legacyAt ?? 0) >= at) return;
    await ctx.db.patch(row._id, { legacy: broken, legacyAt: at });
    if (broken && !row.legacy) await notify(ctx, userId, "run_legacy", "A run became legacy because its route no longer verifies.", "/run/" + encodeURIComponent(runId));
    if (broken) {
      const scores = await ctx.db
        .query("scores")
        .withIndex("by_run", (q) => q.eq("runId", runId))
        .collect();
      for (const score of scores) if (score.ownerId === userId) await ctx.db.delete(score._id);
    }
  },
});
export const saveSettings = mutation({
  args: { payload: v.string() },
  handler: async (ctx, { payload }) => {
    const { userId } = await requirePlayer(ctx);
    const row = await ctx.db
      .query("historySettings")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .first();
    if (row) await ctx.db.patch(row._id, { payload });
    else await ctx.db.insert("historySettings", { ownerId: userId, payload });
  },
});
export const clearRuns = mutation({
  args: {},
  handler: async (ctx) => {
    const { userId } = await requirePlayer(ctx);
    const rows = await ctx.db
      .query("runs")
      .withIndex("by_owner_run", (q) => q.eq("ownerId", userId))
      .collect();
    for (const row of rows) await ctx.db.delete(row._id);
    const scores = await ctx.db
      .query("scores")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .collect();
    for (const score of scores) await ctx.db.delete(score._id);
  },
});
