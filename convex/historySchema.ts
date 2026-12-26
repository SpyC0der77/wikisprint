import { defineTable } from "convex/server";
import { v } from "convex/values";

export const historyTables = {
  guestTransfers: defineTable({ ownerId: v.string(), expiresAt: v.number(), token: v.string() })
    .index("by_owner", ["ownerId"])
    .index("by_token", ["token"]),
  runs: defineTable({
    ownerId: v.string(),
    runId: v.string(),
    payload: v.string(),
    startedAt: v.number(),
    status: v.optional(v.string()),
    legacy: v.optional(v.boolean()),
    legacyAt: v.optional(v.number()),
  }).index("by_owner_run", ["ownerId", "runId"]),
  historySettings: defineTable({ ownerId: v.string(), payload: v.string() }).index("by_owner", ["ownerId"]),
};
