import { defineTable } from "convex/server";
import { v } from "convex/values";

export const socialTables = {
  profiles: defineTable({
    ownerId: v.string(),
    key: v.string(),
    name: v.string(),
    searchName: v.string(),
    bio: v.string(),
    handles: v.optional(v.record(v.string(), v.string())),
  })
    .index("by_owner", ["ownerId"])
    .index("by_key", ["key"])
    .index("by_name", ["searchName"]),
  friendships: defineTable({
    pair: v.string(),
    sender: v.string(),
    recipient: v.string(),
    accepted: v.number(),
    invite: v.optional(v.string()),
    invitedBy: v.optional(v.string()),
  })
    .index("by_pair", ["pair"])
    .index("by_sender", ["sender", "accepted"])
    .index("by_recipient", ["recipient", "accepted"]),
  presence: defineTable({ ownerId: v.string(), session: v.string(), expiresAt: v.number() })
    .index("by_owner", ["ownerId"])
    .index("by_owner_session", ["ownerId", "session"]),
};
