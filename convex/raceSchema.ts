import { defineTable } from "convex/server";
import { v } from "convex/values";

export const raceTables = {
  races: defineTable({
    code: v.string(),
    hostId: v.string(),
    from: v.string(),
    to: v.string(),
    rules: v.string(),
    madeAt: v.number(),
    startsAt: v.optional(v.number()),
  }).index("by_code", ["code"]),
  racers: defineTable({
    code: v.string(),
    ownerId: v.string(),
    name: v.string(),
    joinedAt: v.number(),
    clicks: v.number(),
    current: v.string(),
    status: v.string(),
    finishMs: v.optional(v.number()),
  })
    .index("by_code", ["code"])
    .index("by_code_owner", ["code", "ownerId"]),
};
