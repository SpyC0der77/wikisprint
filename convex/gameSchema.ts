import { defineTable } from "convex/server";
import { v } from "convex/values";

export const gameTables = {
  scores: defineTable({
    board: v.string(),
    ownerId: v.string(),
    name: v.string(),
    timeMs: v.number(),
    clicks: v.number(),
    runId: v.string(),
  })
    .index("by_board_time", ["board", "timeMs"])
    .index("by_owner_board", ["ownerId", "board"])
    .index("by_owner", ["ownerId"])
    .index("by_run", ["runId"]),
  dailies: defineTable({ date: v.string(), from: v.string(), to: v.string() }).index("by_date", ["date"]),
};
