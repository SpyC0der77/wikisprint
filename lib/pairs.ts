import popular from "./popular.json";
import { getSettings } from "./settings";
import { readJson, writeJson } from "./store";
import { canonical } from "./titles";
import { describe, listArticles, load, peekDescription, randomArticles, rememberDescription, WikiError } from "./wiki";

export interface Pair {
  from: string;
  to: string;
}

/** Warms the bylines while the pair waits, so they never pop in after the titles. */
function describePair({ from, to }: Pair) {
  return Promise.all([describe(from), describe(to)]).catch(() => {});
}

const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];

let wide: Promise<string[]> | null = null;
let random: string[] = [];

async function draw(source: "popular" | "wide" | "anything" | "list", avoid: string[]): Promise<string> {
  let titles: string[];
  if (source === "popular") titles = popular;
  else if (source === "wide") titles = await (wide ??= fetch("/pools/wide.json").then((res) => res.json()));
  else if (source === "list") titles = await listArticles(getSettings().list);
  else {
    if (random.length < 2) random = random.concat(await randomArticles());
    titles = [random.pop()!];
  }
  const options = titles.filter((title) => !avoid.includes(title));
  if (options.length) return pick(options);
  if (source === "anything") return draw(source, avoid);
  throw new WikiError(`Couldn't find enough articles on "${getSettings().list}". Pick another list in settings.`);
}

/** Picks a pair and downloads both articles, so starting it is instant. */
async function deal(): Promise<Pair> {
  const { pool, listFor, avoidDirect, banned } = getSettings();
  const source = (end: "start" | "target") =>
    pool === "list" && listFor !== "both" && listFor !== end ? "popular" : pool;
  const avoid = banned.map(canonical);

  const start = await load(await draw(source("start"), avoid));
  avoid.push(start.title);
  let target = await load(await draw(source("target"), avoid));
  for (let tries = 0; tries < 8; tries++) {
    const tooClose = target.title === start.title || (avoidDirect && start.links.includes(target.title));
    if (!tooClose) break;
    target = await load(await draw(source("target"), avoid));
  }
  const pair = { from: start.title, to: target.title };
  await describePair(pair);
  return pair;
}

const READY = 2;
const SAVED_KEY = "wikisprint.next";
let ready: Promise<Pair>[] = [];
let rules = "";

/** Changes whenever a setting that affects random pairs does. */
export function currentRules() {
  const { pool, list, listFor, avoidDirect, banned } = getSettings();
  return JSON.stringify([pool, list, listFor, avoidDirect, banned]);
}

function refill() {
  while (ready.length < READY) {
    const next = deal();
    next.catch(() => {}); // Reported by whoever takes it.
    ready.push(next);
  }
}

/** The next random pair. Two are always waiting, already downloaded. */
export async function nextPair(): Promise<Pair> {
  if (currentRules() !== rules) {
    rules = currentRules();
    ready = [];
  }
  refill();
  const next = ready.shift()!;
  try {
    return await next;
  } finally {
    refill();
    const saving = rules;
    ready[0].then(
      (pair) =>
        writeJson(SAVED_KEY, {
          rules: saving,
          pair,
          bylines: { [pair.from]: peekDescription(pair.from) ?? "", [pair.to]: peekDescription(pair.to) ?? "" },
        }),
      () => {},
    );
  }
}

/** A pair to show the moment the page opens, left over from the last visit if there was one. */
export function instantPair(): Pair | null {
  const saved = readJson<{ rules: string; pair: Pair; bylines?: Record<string, string> } | null>(SAVED_KEY, null);
  if (saved?.rules === currentRules()) {
    for (const [title, text] of Object.entries(saved.bylines ?? {})) if (text) rememberDescription(title, text);
    void describePair(saved.pair);
    return saved.pair;
  }
  const { pool, banned } = getSettings();
  if (pool !== "popular" || banned.length) return null;
  const from = pick(popular);
  const to = pick(popular);
  if (from === to) return null;
  const pair = { from, to };
  void describePair(pair);
  return pair;
}
