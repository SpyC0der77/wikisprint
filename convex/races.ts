import { notify } from "./notifications";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { action, internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requirePlayer } from "./identity";
import { verifyRoute } from "./game";
import { RACE_CODE_RE, RACE_COUNTDOWN_MS, RACE_MAX_PLAYERS } from "../shared/daily";
import { friendPair } from "../shared/social";
import { parseRun, SLACK_MS } from "../server/judge";
import type { RaceView } from "../shared/race";

const byCode = (ctx: QueryCtx, code: string) =>
  RACE_CODE_RE.test(code)
    ? ctx.db
        .query("races")
        .withIndex("by_code", (q) => q.eq("code", code))
        .first()
    : null;
const racerFor = (ctx: QueryCtx, code: string, ownerId: string) =>
  ctx.db
    .query("racers")
    .withIndex("by_code_owner", (q) => q.eq("code", code).eq("ownerId", ownerId))
    .first();
const racersFor = (ctx: QueryCtx, code: string) =>
  ctx.db
    .query("racers")
    .withIndex("by_code", (q) => q.eq("code", code))
    .take(RACE_MAX_PLAYERS);
const nameFor = (p: { userId: string; displayName: string; isSignedIn: boolean }) => {
  const name = (p.displayName ?? "").trim().slice(0, 80);
  return !name || (!p.isSignedIn && name === "Guest") ? `guest-${p.userId.slice(-4)}` : name;
};
const shownName = (name: string, id: string) => (name === "Guest" ? `guest-${id.slice(-4)}` : name);
async function deleteRace(ctx: MutationCtx, race: Doc<"races">) {
  for (const r of await ctx.db
    .query("racers")
    .withIndex("by_code", (q) => q.eq("code", race.code))
    .take(RACE_MAX_PLAYERS * 2))
    await ctx.db.delete(r._id);
  await ctx.db.delete(race._id);
}
function newCode() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

export const race = query({
  args: { code: v.string() },
  handler: async (ctx, { code }): Promise<RaceView | null> => {
    const { userId } = await requirePlayer(ctx);
    const r = await byCode(ctx, code);
    if (!r) return null;
    const racers = await racersFor(ctx, code);
    return {
      code: r.code,
      from: r.from,
      to: r.to,
      rules: r.rules,
      startsAt: r.startsAt ?? null,
      isHost: r.hostId === userId,
      joined: racers.some((p) => p.ownerId === userId),
      racers: racers.map((p) => ({
        name: shownName(p.name, p.ownerId),
        clicks: p.clicks,
        current: p.current,
        status: p.status,
        finishMs: p.finishMs ?? null,
        host: p.ownerId === r.hostId,
        me: p.ownerId === userId,
      })),
    };
  },
});
export const createRace = mutation({
  args: { from: v.string(), to: v.string(), rules: v.string(), friendKey: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const identity = await requirePlayer(ctx);
    const from = args.from.trim(),
      to = args.to.trim();
    if (!from || !to || from.length > 300 || to.length > 300 || from === to)
      throw new Error("Choose two different articles.");
    if (!["classic", "nofind", "links"].includes(args.rules)) throw new Error("Unknown mode.");
    const now = Date.now();
    for (const r of await ctx.db.query("races").order("asc").take(10))
      if (r.madeAt < now - 86_400_000) await deleteRace(ctx, r);
    let code = newCode();
    for (let i = 0; i < 4 && (await byCode(ctx, code)); i++) code = newCode();
    if (await byCode(ctx, code)) throw new Error("Could not create a race code. Try again.");
    if (args.friendKey) {
      if (!identity.isSignedIn) throw new Error("Choose a friend to invite.");
      const me = await ctx.db
        .query("profiles")
        .withIndex("by_owner", (q) => q.eq("ownerId", identity.userId))
        .first();
      const edge =
        me &&
        (await ctx.db
          .query("friendships")
          .withIndex("by_pair", (q) => q.eq("pair", friendPair(me.key, args.friendKey!)))
          .first());
      if (!me || !edge?.accepted || (edge.sender !== args.friendKey && edge.recipient !== args.friendKey))
        throw new Error("Choose a friend to invite.");
      await ctx.db.patch(edge._id, { invite: code, invitedBy: me.key });
      const recipient = await ctx.db.query("profiles").withIndex("by_key", q => q.eq("key", args.friendKey!)).first();
      if (recipient) await notify(ctx, recipient.ownerId, "race_invite", me.name.charAt(0).toUpperCase() + me.name.slice(1) + " invited you to race " + from + " → " + to + ".", "/friends");
    }
    await ctx.db.insert("races", { code, hostId: identity.userId, from, to, rules: args.rules, madeAt: now });
    await ctx.db.insert("racers", {
      code,
      ownerId: identity.userId,
      name: nameFor(identity),
      joinedAt: now,
      clicks: 0,
      current: "",
      status: "racing",
    });
    return code;
  },
});
export const joinRace = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const p = await requirePlayer(ctx);
    const r = await byCode(ctx, code);
    if (!r) throw new Error("That race doesn't exist.");
    if (await racerFor(ctx, code, p.userId)) return;
    if (r.startsAt) throw new Error("That race has already started.");
    if ((await racersFor(ctx, code)).length >= RACE_MAX_PLAYERS)
      throw new Error(`Races hold ${RACE_MAX_PLAYERS} players.`);
    await ctx.db.insert("racers", {
      code,
      ownerId: p.userId,
      name: nameFor(p),
      joinedAt: Date.now(),
      clicks: 0,
      current: "",
      status: "racing",
    });
  },
});
export const leaveRace = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const { userId } = await requirePlayer(ctx);
    const r = await byCode(ctx, code);
    if (!r) return;
    const p = await racerFor(ctx, code, userId);
    if (!p) return;
    if (r.startsAt) {
      if (p.status === "racing") await ctx.db.patch(p._id, { status: "quit" });
      return;
    }
    if (r.hostId === userId) await deleteRace(ctx, r);
    else await ctx.db.delete(p._id);
  },
});
export const startRace = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const { userId } = await requirePlayer(ctx);
    const r = await byCode(ctx, code);
    if (!r) throw new Error("That race doesn't exist.");
    if (r.hostId !== userId) throw new Error("Only the host can start the race.");
    if (r.startsAt) return r.startsAt;
    const startsAt = Date.now() + RACE_COUNTDOWN_MS;
    await ctx.db.patch(r._id, { startsAt });
    return startsAt;
  },
});
export const raceProgress = mutation({
  args: { code: v.string(), clicks: v.number(), current: v.string() },
  handler: async (ctx, { code, clicks, current }) => {
    const { userId } = await requirePlayer(ctx);
    if (!Number.isFinite(clicks) || clicks < 0 || clicks > 1000 || current.length > 300) return;
    const r = await byCode(ctx, code);
    if (!r?.startsAt || Date.now() < r.startsAt) return;
    const p = await racerFor(ctx, code, userId);
    if (!p || p.status !== "racing") return;
    await ctx.db.patch(p._id, { clicks: Math.round(clicks), current });
  },
});
export const finishRaceInternal = internalMutation({
  args: {
    code: v.string(),
    userId: v.string(),
    outcome: v.string(),
    payload: v.string(),
    routeOk: v.boolean(),
    receivedAt: v.number(),
  },
  handler: async (ctx, { code, userId, outcome, payload, routeOk, receivedAt }) => {
    const r = await byCode(ctx, code);
    if (!r?.startsAt) return { status: "racing" };
    const p = await racerFor(ctx, code, userId);
    if (!p || p.status !== "racing") return { status: p?.status ?? "racing" };
    const run = parseRun(payload);
    if (outcome !== "finished" || !run || run.steps.length < 2) {
      await ctx.db.patch(p._id, { status: "quit", clicks: run ? run.steps.length - 1 : p.clicks });
      return { status: "quit" };
    }
    const from = run.steps[0].title,
      to = run.steps[run.steps.length - 1].title;
    const status =
      from === r.from &&
      to === r.to &&
      receivedAt >= r.startsAt &&
      run.timeMs >= receivedAt - r.startsAt - SLACK_MS &&
      routeOk
        ? "finished"
        : "unverified";
    await ctx.db.patch(p._id, {
      status,
      clicks: run.steps.length - 1,
      current: to,
      ...(status === "finished" ? { finishMs: run.timeMs } : {}),
    });
    return { status };
  },
});
export const raceFinish = action({
  args: { code: v.string(), outcome: v.string(), payload: v.string() },
  handler: async (ctx, { code, outcome, payload }): Promise<{ status: string }> => {
    const receivedAt = Date.now();
    const { userId } = await requirePlayer(ctx);
    if (payload.length > 64_000) throw new Error("Invalid run data.");
    const run = parseRun(payload);
    const routeOk =
      outcome === "finished" && !!run && run.steps.length >= 2 && (await verifyRoute(run.steps)) === "ok";
    return await ctx.runMutation(internal.races.finishRaceInternal, {
      code,
      userId,
      outcome,
      payload,
      routeOk,
      receivedAt,
    });
  },
});
