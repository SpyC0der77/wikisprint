import { api, convex } from "./api";

export type RankingStatus = {
  status: "checking" | "pending" | "queued" | "ranked" | "verified" | "unranked" | "posting-failed" | "unknown";
  detail?: string;
};

type Check = {
  ranked: boolean;
  provisional?: boolean;
  reason?: string;
  status: "ranked" | "verified" | "pending" | "unranked" | "posting-failed";
  places?: { board: string; rank: number | null; total: number }[];
};

export async function checkRun(runId: string, payload: string): Promise<Check | null> {
  try { return await convex.action(api.game.check, { runId, payload }); }
  catch { return null; }
}
