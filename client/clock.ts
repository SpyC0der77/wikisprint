import { api, convex } from "./api";

let serverOffset = 0;
export const getServerOffset = () => serverOffset;

/** Server time plus a signed start token. The server ranks a run only if it carries one, and never as faster than its own clock. */
export async function serverStamp(): Promise<{ now: number; token: string | null; offset: number } | null> {
  try {
    const t0 = Date.now();
    const data = await Promise.race([
      convex.action(api.game.clock, {}),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 1500)),
    ]);
    const t1 = Date.now();
    serverOffset = data.now - (t0 + t1) / 2;
    return { now: data.now, token: typeof data.token === "string" ? data.token : null, offset: serverOffset };
  } catch { return null; }
}
