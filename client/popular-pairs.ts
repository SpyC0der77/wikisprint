import popular from "../shared/popular.json";
import { seededRandom } from "../shared/daily";
import { checkPair } from "./pairs";
import { shortestPathInfo } from "./six-degrees";

export type PopularPair = { from: string; to: string; degrees: number };

const pool = popular as string[];
const cache = new Map<string, Promise<PopularPair[]>>();

/** Popular pairs from the day's seed that are at least two clicks apart, checked with Six Degrees of Wikipedia. */
export function popularPairsFor(seed: string, count = 5): Promise<PopularPair[]> {
  const key = `${seed}:${count}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = buildPopularPairs(seed, count);
    cache.set(key, pending);
  }
  return pending;
}

async function buildPopularPairs(seed: string, count: number) {
  const random = seededRandom(`wikisprint-popular-pairs:${seed}`);
  const candidates: [string, string][] = [];
  const seen = new Set<string>();
  const wanted = Math.min(pool.length, count * 2);
  for (let tries = 0; candidates.length < wanted && tries < wanted * 8; tries++) {
    const from = pool[Math.floor(random() * pool.length)];
    const to = pool[Math.floor(random() * pool.length)];
    if (from === to) continue;
    const key = [from, to].sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push([from, to]);
  }

  const found: (PopularPair | null)[] = new Array(candidates.length).fill(null);
  let next = 0;
  let accepted = 0;
  const worker = async () => {
    while (accepted < count && next < candidates.length) {
      const index = next++;
      const pair = await validatePair(candidates[index][0], candidates[index][1]);
      if (pair) {
        found[index] = pair;
        accepted++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, worker));

  const unique = new Map<string, PopularPair>();
  for (const pair of found) {
    if (!pair) continue;
    const key = [pair.from, pair.to].sort().join("|");
    if (!unique.has(key)) unique.set(key, pair);
    if (unique.size >= count) break;
  }
  return [...unique.values()];
}

async function validatePair(from: string, to: string): Promise<PopularPair | null> {
  try {
    const info = await shortestPathInfo(from, to);
    const path = info.paths[0];
    if (!path || path.length < 3) return null;
    const start = info.source || path[0], end = info.target || path[path.length - 1];
    if (!start || !end || start === end) return null;
    return { from: start, to: end, degrees: path.length - 1 };
  } catch {
    try {
      const pair = await checkPair(from, to);
      if (!pair || pair.direct || pair.from === pair.to) return null;
      return { from: pair.from, to: pair.to, degrees: 2 };
    } catch {
      return null;
    }
  }
}
