export const PROFILE_ID_RE = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const SOCIAL_LIMIT = 24;
export type PlayerCard = { key: string; name: string };
export type Relationship = "none" | "incoming" | "outgoing" | "friends";
export type FriendAction = "request" | "accept" | "decline" | "cancel" | "remove";

export const friendPair = (a: string, b: string) => a < b ? `${a}:${b}` : `${b}:${a}`;

export function relationship(viewer: string, edge: { sender: string; accepted: number } | null): Relationship {
  if (!edge) return "none";
  if (edge.accepted) return "friends";
  return edge.sender === viewer ? "outgoing" : "incoming";
}

export const friendActionAllowed = (state: Relationship, action: string): action is FriendAction =>
  (state === "none" && action === "request") ||
  (state === "incoming" && (action === "accept" || action === "decline")) ||
  (state === "outgoing" && action === "cancel") ||
  (state === "friends" && action === "remove");
