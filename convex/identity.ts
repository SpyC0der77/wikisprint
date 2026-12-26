import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import { internalQuery, query, type QueryCtx, type ActionCtx } from "./_generated/server";

type Player = { userId: string; isSignedIn: boolean; displayName: string };

async function readPlayer(ctx: QueryCtx): Promise<Player> {
  const id = await getAuthUserId(ctx);
  const user = id && (await ctx.db.get(id));
  if (!user) throw new Error("Sign in required.");
  return {
    userId: user._id,
    isSignedIn: !user.isAnonymous,
    displayName: user.name?.trim().slice(0, 80) || `guest-${user._id.slice(-4)}`,
  };
}

export const current = query({ args: {}, handler: readPlayer });
export const forAction = internalQuery({ args: {}, handler: readPlayer });
export async function requirePlayer(ctx: QueryCtx | ActionCtx): Promise<Player> {
  return "db" in ctx ? readPlayer(ctx) : ctx.runQuery(internal.identity.forAction, {});
}
