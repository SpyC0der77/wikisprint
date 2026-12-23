import { defineTable } from "convex/server";
import { v } from "convex/values";

export const notificationTables = {
  notifications: defineTable({
    ownerId: v.string(),
    type: v.string(),
    message: v.string(),
    path: v.string(),
    read: v.boolean(),
  }).index("by_owner", ["ownerId"]).index("by_owner_read", ["ownerId", "read"]),
};
