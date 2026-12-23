import { notify } from "./notifications";
import { normalizeHandles } from "../shared/socialLinks";
﻿import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { query, mutation, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { requirePlayer } from "./identity";
import { PROFILE_ID_RE, SOCIAL_LIMIT, friendPair, relationship, friendActionAllowed } from "../shared/social";

const TTL = 60_000;
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
const card = (p: Doc<"profiles">) => ({ key: p.key, name: p.name });
const owner = (ctx: QueryCtx, id: string) =>
  ctx.db
    .query("profiles")
    .withIndex("by_owner", (q) => q.eq("ownerId", id))
    .first();
const profile = (ctx: QueryCtx, key: string) =>
  PROFILE_ID_RE.test(key)
    ? ctx.db
        .query("profiles")
        .withIndex("by_key", (q) => q.eq("key", key))
        .first()
    : null;
const edgeFor = (ctx: QueryCtx, a: string, b: string) =>
  ctx.db
    .query("friendships")
    .withIndex("by_pair", (q) => q.eq("pair", friendPair(a, b)))
    .first();
const other = (edge: Doc<"friendships">, key: string) => (edge.sender === key ? edge.recipient : edge.sender);
async function connections(ctx: QueryCtx, key: string, accepted = false) {
  const [sent, received] = await Promise.all([
    ctx.db
      .query("friendships")
      .withIndex("by_sender", (q) => (accepted ? q.eq("sender", key).eq("accepted", 1) : q.eq("sender", key)))
      .take(SOCIAL_LIMIT),
    ctx.db
      .query("friendships")
      .withIndex("by_recipient", (q) =>
        accepted ? q.eq("recipient", key).eq("accepted", 1) : q.eq("recipient", key),
      )
      .take(SOCIAL_LIMIT),
  ]);
  return [...sent, ...received];
}
async function signedIn(ctx: QueryCtx) {
  const p = await requirePlayer(ctx);
  if (!p.isSignedIn) throw new Error("Sign in required.");
  return p;
}

export const playerSearch = query({
  args: { input: v.string() },
  handler: async (ctx, { input }) => {
    const name = clean(input.slice(0, 40)).toLowerCase();
    if (name.length < 2) return [];
    return (
      await ctx.db
        .query("profiles")
        .withIndex("by_name", (q) => q.gte("searchName", name).lte("searchName", name + "\uffff"))
        .take(20)
    ).map(card);
  },
});
export const socialHome = query({
  args: {},
  handler: async (ctx) => {
    const identity = await requirePlayer(ctx);
    const me = identity.isSignedIn ? await owner(ctx, identity.userId) : null;
    if (!me) return { profile: null, people: [] };
    const people = await Promise.all(
      (await connections(ctx, me.key)).map(async (edge: Doc<"friendships">) => {
        const p = await profile(ctx, other(edge, me.key));
        if (!p) return null;
        const state = relationship(me.key, edge);
        const race =
          state === "friends" && edge.invite && edge.invitedBy === p.key
            ? await ctx.db
                .query("races")
                .withIndex("by_code", (q) => q.eq("code", edge.invite!))
                .first()
            : null;
        const racer = race
          ? await ctx.db
              .query("racers")
              .withIndex("by_code_owner", (q) => q.eq("code", race.code).eq("ownerId", me.ownerId))
              .first()
          : null;
        const invite =
          race && !race.startsAt && race.hostId === p.ownerId && !racer
            ? { code: race.code, from: race.from, to: race.to, expires: race.madeAt + 86_400_000 }
            : null;
        const sessions =
          state !== "friends"
            ? []
            : await ctx.db
                .query("presence")
                .withIndex("by_owner", (q) => q.eq("ownerId", p.ownerId))
                .collect();
        return { ...card(p), state, invite, online: sessions.some((s) => s.expiresAt > Date.now()) };
      }),
    );
    return { profile: { ...card(me), bio: me.bio, handles: me.handles }, people: people.filter((person) => person !== null) };
  },
});
export const publicProfile = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const p = await profile(ctx, key);
    if (!p) return null;
    const identity = await requirePlayer(ctx);
    const viewer = identity.isSignedIn ? await owner(ctx, identity.userId) : null;
    const own = viewer?.key === key;
    const scores = await ctx.db
      .query("scores")
      .withIndex("by_owner", (q) => q.eq("ownerId", p.ownerId))
      .order("desc")
      .take(12);
    const mutuals: { key: string; name: string }[] = [];
    let mutualCount = 0;
    let state = relationship("", null);
    if (viewer && !own) {
      state = relationship(viewer.key, await edgeFor(ctx, viewer.key, key));
      const [theirs, mine] = await Promise.all([connections(ctx, key, true), connections(ctx, viewer.key, true)]);
      const ids = new Set(mine.map((e) => other(e, viewer.key)));
      const common = theirs.map((e) => other(e, key)).filter((id) => ids.has(id));
      mutualCount = common.length;
      for (const id of common.slice(0, 8)) {
        const person = await profile(ctx, id);
        if (person) mutuals.push(card(person));
      }
    }
    return {
      ...card(p),
      bio: p.bio,
      handles: p.handles,
      own,
      canRequest: !!viewer,
      state,
      mutuals,
      mutualCount,
      scores: scores.map(({ board, timeMs, clicks }) => ({ board, timeMs, clicks })),
    };
  },
});
export const saveProfile = mutation({
  args: { name: v.string(), bio: v.string(), handles: v.optional(v.record(v.string(), v.string())) },
  handler: async (ctx, args) => {
    const { userId } = await signedIn(ctx);
    const name = clean(args.name),
      bio = clean(args.bio);
    if (name.length < 2 || name.length > 40 || bio.length > 160)
      throw new Error("Use a name of 2–40 characters and a bio up to 160 characters.");
    const p = await owner(ctx, userId);
    const handles = normalizeHandles(args.handles ?? p?.handles ?? {});
    const values = { name, searchName: name.toLowerCase(), bio, handles };
    if (p) {
      if (p.name !== name || p.bio !== bio || JSON.stringify(p.handles) !== JSON.stringify(handles)) await ctx.db.patch(p._id, values);
      return p.key;
    }
    const key = crypto.randomUUID();
    await ctx.db.insert("profiles", { ownerId: userId, key, ...values });
    return key;
  },
});
export const changeFriendship = mutation({
  args: { key: v.string(), action: v.string() },
  handler: async (ctx, { key, action }) => {
    const { userId } = await signedIn(ctx);
    const [me, p] = await Promise.all([owner(ctx, userId), profile(ctx, key)]);
    if (!me || !p || me.key === p.key) throw new Error("Choose another player with a public profile.");
    const edge = await edgeFor(ctx, me.key, key);
    if (!friendActionAllowed(relationship(me.key, edge), action)) return;
    if (action === "request") {
      const [sent, received] = await Promise.all([
        ctx.db
          .query("friendships")
          .withIndex("by_sender", (q) => q.eq("sender", me.key))
          .take(SOCIAL_LIMIT),
        ctx.db
          .query("friendships")
          .withIndex("by_recipient", (q) => q.eq("recipient", key))
          .take(SOCIAL_LIMIT),
      ]);
      if (sent.length >= SOCIAL_LIMIT || received.length >= SOCIAL_LIMIT)
        throw new Error("This request would exceed a player’s friends and requests limit.");
      await notify(ctx, p.ownerId, "friend_request", me.name.charAt(0).toUpperCase() + me.name.slice(1) + " sent you a friend request.", "/friends");
      await ctx.db.insert("friendships", {
        pair: friendPair(me.key, key),
        sender: me.key,
        recipient: key,
        accepted: 0,
      });
    } else if (edge) {
      if (action === "accept") {
        await ctx.db.patch(edge._id, { accepted: 1 });
        await notify(ctx, p.ownerId, "friend_accepted", me.name.charAt(0).toUpperCase() + me.name.slice(1) + " accepted your friend request.", "/player/" + me.key);
      }
      else await ctx.db.delete(edge._id);
    }
  },
});
export const dismissInvite = mutation({
  args: { key: v.string(), code: v.string() },
  handler: async (ctx, { key, code }) => {
    const { userId } = await signedIn(ctx);
    const me = await owner(ctx, userId);
    if (!me) return;
    const edge = await edgeFor(ctx, me.key, key);
    if (edge?.accepted && edge.invitedBy === key && edge.invite === code)
      await ctx.db.patch(edge._id, { invite: "", invitedBy: "" });
  },
});
export const heartbeat = mutation({
  args: { session: v.string(), online: v.boolean() },
  handler: async (ctx, { session, online }) => {
    const { userId } = await signedIn(ctx);
    if (!session || session.length > 200) throw new Error("Invalid session.");
    const row = await ctx.db
      .query("presence")
      .withIndex("by_owner_session", (q) => q.eq("ownerId", userId).eq("session", session))
      .first();
    if (!online) {
      if (row) await ctx.db.delete(row._id);
      return;
    }
    const expiresAt = Date.now() + TTL;
    const id = row
      ? (await ctx.db.patch(row._id, { expiresAt }), row._id)
      : await ctx.db.insert("presence", { ownerId: userId, session, expiresAt });
    await ctx.scheduler.runAfter(TTL, internal.social.expirePresence, { id, expiresAt });
  },
});
export const expirePresence = internalMutation({
  args: { id: v.id("presence"), expiresAt: v.number() },
  handler: async (ctx, { id, expiresAt }) => {
    const row = await ctx.db.get(id);
    if (row && row.expiresAt === expiresAt && row.expiresAt <= Date.now()) await ctx.db.delete(id);
  },
});
