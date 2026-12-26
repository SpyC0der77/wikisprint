import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { requirePlayer } from "./identity";

export async function notify(ctx: MutationCtx, ownerId: string, type: string, message: string, path: string) {
  await ctx.db.insert("notifications", { ownerId, type, message, path, read: false });
}

export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const { userId } = await requirePlayer(ctx);
    return ctx.db.query("notifications").withIndex("by_owner", q => q.eq("ownerId", userId))
      .order("desc").paginate(paginationOpts);
  },
});
export const unread = query({
  args: {},
  handler: async (ctx) => {
    const { userId } = await requirePlayer(ctx);
    return (await ctx.db.query("notifications").withIndex("by_owner_read", q => q.eq("ownerId", userId).eq("read", false)).take(1)).length > 0;
  },
});
export const markRead = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, { id }) => {
    const { userId } = await requirePlayer(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.ownerId !== userId) throw new Error("Notification not found.");
    if (!row.read) await ctx.db.patch(id, { read: true });
  },
});
