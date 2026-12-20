// The server clock, its budget level, and a signed start token for a run about to begin.
import { identityHeaders, noteBudget } from "./sync";

let serverOffset = 0;
export const getServerOffset = () => serverOffset;

/** Server time plus a signed start token. The server ranks a run only if it carries one, and never as faster than its own clock. */
export async function serverStamp(): Promise<{ now: number; token: string | null; offset: number } | null> {
  try {
    const t0 = Date.now();
    const response = await Promise.race([
      fetch("/api/clock", { headers: identityHeaders(), cache: "no-store" }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 1500)),
    ]);
    const t1 = Date.now();
    if (!response.ok) return null;
    const data = await response.json() as { now?: unknown; token?: unknown; budget?: unknown };
    if (typeof data.now !== "number") return null;
    noteBudget(data.budget);
    serverOffset = data.now - (t0 + t1) / 2;
    return { now: data.now, token: typeof data.token === "string" ? data.token : null, offset: serverOffset };
  } catch { return null; }
}
