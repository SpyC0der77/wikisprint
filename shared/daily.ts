// Shared by client and server so both pick the same daily pair from the same seed.

export const dayKey = (ms: number = Date.now()) => new Date(ms).toISOString().slice(0, 10);

/** True only for a real calendar date written as YYYY-MM-DD. */
export function isDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function seededRandom(seedText: string) {
  let state = 2166136261;
  for (let i = 0; i < seedText.length; i++) { state ^= seedText.charCodeAt(i); state = Math.imul(state, 16777619); }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The candidate pairs for a day, in the order they are tried. Each is skipped if it turns out to be one click. */
export function dailyCandidates(date: string, pool: string[], attempts = 6): [string, string][] {
  const random = seededRandom(`wikisprint-daily:${date}`);
  const out: [string, string][] = [];
  for (let attempt = 0; attempt < attempts; attempt++) {
    const from = pool[Math.floor(random() * pool.length)];
    let to = pool[Math.floor(random() * pool.length)];
    // Capsule server code allows only bounded loops; a pool of thousands never repeats 64 times running.
    for (let redraw = 0; redraw < 64 && to === from; redraw++) to = pool[Math.floor(random() * pool.length)];
    out.push([from, to]);
  }
  return out;
}

export const RACE_CODE_RE = /^[a-z0-9]{6}$/;
export const RACE_MAX_PLAYERS = 8;
export const RACE_COUNTDOWN_MS = 5000;
