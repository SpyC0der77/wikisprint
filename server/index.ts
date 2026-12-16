import { capsule, mutation, number, query, string, table, userId } from "lakebed/server";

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
  },
  mutations: {
    saveRun: mutation(async (ctx, runId: string, startedAt: number, payload: string) => {
      const { userId } = ctx.auth.requireIdentity();
      if (runId.length > 80 || payload.length > 64_000 || !Number.isFinite(startedAt)) throw new Error("Invalid run data.");
      const rows = await ctx.db.runs.withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(500);
      if (rows.some((row) => row.runId === runId)) return;
      if (rows.length >= 500) await ctx.db.runs.delete(rows.at(-1)!.id);
      await ctx.db.runs.insert({ ownerId: userId, runId, startedAt, payload });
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
    }),
  },
});
