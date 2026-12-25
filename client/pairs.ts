import { api, convex } from "./api";
// Wikipedia lookups used to choose pairs and today's daily pair.
import popular from "../shared/popular.json";
import { dailyCandidates } from "../shared/daily";
import { loadArticle, cleanTitle, type Article } from "./wiki";
import type { DailyPair } from "./model";

export async function wikiQuery<T>(params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  const response = await fetch(`https://en.wikipedia.org/w/api.php?${query}`);
  if (!response.ok) throw new Error("Can't reach Wikipedia. Check your connection.");
  return response.json() as Promise<T>;
}

const descriptions = new Map<string, Promise<string>>();
export async function description(title: string) {
  const key = cleanTitle(title);
  let pending = descriptions.get(key);
  if (!pending) {
    pending = wikiQuery<{ query?: { pages: { description?: string }[] } }>({ action: "query", prop: "description", redirects: "1", titles: key, maxage: "86400", smaxage: "86400" }).then((data) => data.query?.pages[0]?.description ?? "");
    descriptions.set(key, pending);
  }
  return pending;
}

type PairCheckPage = { title: string; missing?: boolean; invalid?: boolean; description?: string; links?: { title: string }[] };
/** One small API call in place of downloading both articles: resolves redirects, finds missing pages and checks for a direct link. */
export async function checkPair(from: string, to: string) {
  const data = await wikiQuery<{ query?: { normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[]; pages?: PairCheckPage[] } }>({
    action: "query", titles: `${cleanTitle(from)}|${cleanTitle(to)}`, redirects: "1", prop: "links|description", pltitles: cleanTitle(to), plnamespace: "0", pllimit: "max",
  });
  const query = data.query ?? {};
  const resolve = (title: string) => {
    let name = cleanTitle(title);
    name = query.normalized?.find((entry) => entry.from === name)?.to ?? name;
    return query.redirects?.find((entry) => entry.from === name)?.to ?? name;
  };
  const page = (title: string) => query.pages?.find((entry) => entry.title === resolve(title));
  const first = page(from), last = page(to);
  if (!first || !last || first.missing || first.invalid || last.missing || last.invalid) return null;
  for (const entry of [first, last]) if (!descriptions.has(entry.title)) descriptions.set(entry.title, Promise.resolve(entry.description ?? ""));
  const direct = !!first.links?.some((link) => link.title === last.title || link.title === cleanTitle(to));
  return { from: first.title, to: last.title, direct };
}

const dailyCache = new Map<string, Promise<DailyPair>>();
const dailyResults = new Map<string, DailyPair>();
export function cachedDailyPair(date: string): DailyPair | null {
  return dailyResults.get(date) ?? null;
}
export function dailyPairFor(date: string): Promise<DailyPair> {
  const cached = dailyResults.get(date);
  if (cached) return Promise.resolve(cached);
  let pending = dailyCache.get(date);
  if (!pending) {
    pending = prepareDailyPair(date).then((pair) => {
      dailyResults.set(date, pair);
      return pair;
    });
    dailyCache.set(date, pending);
    pending.catch(() => { if (dailyCache.get(date) === pending) dailyCache.delete(date); });
  }
  return pending;
}

async function prepareDailyPair(date: string): Promise<DailyPair> {
  // The server owns the daily pair (it checks daily runs against it), so ask it first.
  try {
    const data = await convex.action(api.game.daily, { date });
    if ("from" in data) return { date, from: data.from, to: data.to };
  } catch { /* fall back to working it out here, the same way */ }
  for (const [from, to] of dailyCandidates(date, popular as string[])) {
    const [first, last] = await Promise.all([loadArticle(from), loadArticle(to)]);
    if (first.title === last.title || first.links.includes(last.title)) continue;
    return { date, from: first.title, to: last.title };
  }
  throw new Error("Today's daily pair couldn't be prepared.");
}

export function pairFromUrl() {
  try {
    const params = new URLSearchParams(location.search);
    const from = (params.get("from") ?? "").trim(), to = (params.get("to") ?? "").trim();
    if (from && to && cleanTitle(from) !== cleanTitle(to)) return { from, to };
  } catch {}
  return { from: "", to: "" };
}

export function readList(html: string) {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const pickRows = (selector: string) => {
    const found = new Set<string>();
    for (const row of body.querySelectorAll(selector)) {
      if (row.closest(".navbox,.infobox,.sidebar,.reflist,.references,.hatnote,.metadata,.toc,sup")) continue;
      const target = row.querySelector<HTMLElement>("a[data-article]")?.dataset.article;
      if (target && !/^(Lists? of|Index of|Outline of) /.test(target)) found.add(target);
    }
    return [...found];
  };
  const rows = pickRows("table.wikitable tr"), bullets = pickRows("li");
  return rows.length >= 15 || rows.length > bullets.length ? rows : bullets;
}
