// Talks to Wikipedia straight from the browser. Each player uses their own
// connection to Wikipedia's CDN, so there is no server in the middle to slow
// clicks down or to hit a shared rate limit.

import { articleTitle, canonical } from "./titles";

const API = "https://en.wikipedia.org/w/api.php";
const CACHE_LIMIT = 90;
const PARALLEL = 6;
/** Most links one article may load ahead, so a page of navboxes can't run away. */
const AHEAD_LIMIT = 150;

export interface Article {
  title: string;
  body: HTMLElement;
  /** Every article this one links to, in reading order. */
  links: string[];
}

interface Entry {
  title: string;
  html: string;
  article?: Article;
}

export class WikiError extends Error {}

interface ParseResponse {
  error?: { code: string; info: string };
  parse?: { title: string; text: string };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init).catch((error: Error) => {
      if (error.name === "AbortError") throw error;
      return null;
    });
    if (res?.ok) return res.json() as Promise<T>;
    const retryable = !res || res.status === 429 || res.status >= 500;
    if (!retryable || attempt === 3) {
      throw new WikiError(
        res?.status === 429
          ? "Wikipedia is asking us to slow down. Give it a few seconds."
          : "Can't reach Wikipedia. Check your connection.",
      );
    }
    await wait(400 * 2 ** attempt);
  }
}

function query<T>(params: Record<string, string>, init?: RequestInit) {
  const search = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  return request<T>(`${API}?${search}`, init);
}

// --- articles -------------------------------------------------------------

/** Loaded articles by canonical title, least recently used first. */
const cache = new Map<string, Entry>();
/** Every title we've asked for, including redirects, to its canonical title. */
const names = new Map<string, string>();
const inFlight = new Map<string, Promise<Entry>>();

function cached(title: string) {
  const name = names.get(canonical(title));
  const entry = name === undefined ? undefined : cache.get(name);
  if (entry) {
    cache.delete(entry.title);
    cache.set(entry.title, entry);
  }
  return entry;
}

function fetchEntry(title: string, priority: RequestPriority): Promise<Entry> {
  const key = canonical(title);
  const existing = cached(key);
  if (existing) return Promise.resolve(existing);
  const running = inFlight.get(key);
  if (running) return running;

  const promise = query<ParseResponse>(
    {
      action: "parse",
      page: key,
      redirects: "1",
      prop: "text",
      disableeditsection: "1",
      disablelimitreport: "1",
      disabletoc: "1",
      maxage: "3600",
      smaxage: "3600",
    },
    { priority },
  )
    .then(({ parse, error }) => {
      if (!parse) {
        throw new WikiError(
          error?.code === "missingtitle" || error?.code === "invalidtitle"
            ? `Wikipedia has no article called "${key}".`
            : "Wikipedia couldn't open that article.",
        );
      }
      const entry: Entry = { title: parse.title, html: parse.text };
      names.set(key, entry.title);
      names.set(entry.title, entry.title);
      cache.set(entry.title, entry);
      if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
      return entry;
    })
    .finally(() => inFlight.delete(key));

  inFlight.set(key, promise);
  return promise;
}

function open(entry: Entry): Article {
  entry.article ??= build(entry.title, entry.html);
  entry.html = "";
  return entry.article;
}

/** The article if it is already here, parsed and ready to show. */
export function peek(title: string): Article | null {
  const entry = cached(title);
  return entry ? open(entry) : null;
}

export async function load(title: string): Promise<Article> {
  return open(await fetchEntry(title, "high"));
}

function build(title: string, html: string): Article {
  const body = new DOMParser().parseFromString(html, "text/html").body.firstElementChild as HTMLElement;
  const links = new Set<string>();

  for (const link of body.querySelectorAll("a")) {
    const href = link.getAttribute("href") ?? "";
    if (href.startsWith("#")) continue;
    const target = articleTitle(href);
    link.removeAttribute("title");
    if (target) {
      link.dataset.article = target;
      links.add(target);
    } else {
      // Files, categories, red links and other sites are off the course.
      link.removeAttribute("href");
      link.removeAttribute("target");
    }
  }

  for (const image of body.querySelectorAll("img")) {
    image.loading = "lazy";
    image.decoding = "async";
  }

  // Wikipedia collapses these with a script we don't load.
  for (const table of body.querySelectorAll(".mw-collapsible")) {
    const heading = table.querySelector(":scope > caption, :scope > tbody > tr:first-child > th, :scope > .mw-collapsible-toggle");
    if (!heading || table.closest(".navbox")) {
      table.classList.remove("mw-collapsed");
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wiki-toggle";
    button.textContent = table.classList.contains("mw-collapsed") ? "show" : "hide";
    heading.append(button);
  }

  return { title, body, links: [...links] };
}

// --- loading ahead ----------------------------------------------------------

const queue = new Set<string>();
let active = 0;
let spent = 0;

function pump() {
  while (active < PARALLEL && queue.size > 0) {
    const title = queue.values().next().value!;
    queue.delete(title);
    if (cached(title)) continue;
    active++;
    spent++;
    fetchEntry(title, "low")
      .catch(() => {}) // A real click retries and reports the error.
      .finally(() => {
        active--;
        pump();
      });
  }
}

export function loadAhead(titles: string[]) {
  for (const title of titles) {
    if (spent + queue.size >= AHEAD_LIMIT) break;
    if (!cached(title)) queue.add(title);
  }
  pump();
}

/** Links that scrolled away before their turn don't need loading. */
export function forget(title: string) {
  queue.delete(title);
}

/** Starts a fresh budget. Call when the player lands on a new article. */
export function resetAhead() {
  queue.clear();
  spent = 0;
}

/** Downloads now and parses, so the click only has to paint. */
export function warm(title: string) {
  queue.delete(canonical(title));
  fetchEntry(title, "high").then(open, () => {});
}

// --- lookups ----------------------------------------------------------------

export interface Suggestion {
  title: string;
  description: string;
}

export async function search(text: string, signal: AbortSignal): Promise<Suggestion[]> {
  const url = `https://en.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(text)}&limit=7`;
  const { pages } = await request<{ pages: { title: string; description: string | null }[] }>(url, { signal });
  for (const page of pages) descriptions.set(page.title, page.description ?? "");
  return pages.map(({ title, description }) => ({ title, description: description ?? "" }));
}

const descriptions = new Map<string, string>();

/** A byline already known, without asking the network. */
export function peekDescription(title: string): string | undefined {
  return descriptions.get(canonical(title));
}

/** Fills in a byline carried over from an earlier visit. */
export function rememberDescription(title: string, text: string) {
  descriptions.set(canonical(title), text);
}

export async function describe(title: string): Promise<string> {
  const key = canonical(title);
  const known = descriptions.get(key);
  if (known !== undefined) return known;
  const data = await query<{ query?: { pages: { description?: string }[] } }>({
    action: "query",
    prop: "description",
    redirects: "1",
    titles: key,
    maxage: "86400",
    smaxage: "86400",
  });
  const description = data.query?.pages[0]?.description ?? "";
  descriptions.set(key, description);
  return description;
}

/** A batch of random articles, skipping very short stubs. */
export async function randomArticles(): Promise<string[]> {
  const data = await query<{ query: { random: { title: string }[] } }>({
    action: "query",
    list: "random",
    rnnamespace: "0",
    rnminsize: "4000",
    rnlimit: "20",
  });
  return data.query.random.map((page) => page.title);
}

const lists = new Map<string, Promise<string[]>>();

/** The articles a Wikipedia list page is a list of. */
export function listArticles(title: string): Promise<string[]> {
  const key = canonical(title);
  let promise = lists.get(key);
  if (!promise) {
    promise = load(key).then(({ body }) => listItems(body));
    promise.catch(() => lists.delete(key));
    lists.set(key, promise);
  }
  return promise;
}

const NOT_LIST = ".navbox, .infobox, .sidebar, .reflist, .references, .hatnote, .metadata, .toc, sup";

function listItems(body: HTMLElement): string[] {
  const firstLinks = (selector: string) => {
    const found = new Set<string>();
    for (const row of body.querySelectorAll(selector)) {
      if (row.closest(NOT_LIST)) continue;
      const link = [...row.querySelectorAll<HTMLElement>("a[data-article]")].find((a) => !a.closest("sup"));
      const target = link?.dataset.article;
      if (target && !/^(Lists? of|Index of|Outline of) /.test(target)) found.add(target);
    }
    return [...found];
  };
  // Most lists are one big table. The rest are bullet points.
  const rows = firstLinks("table.wikitable tr");
  const bullets = firstLinks("li");
  return rows.length >= 15 || rows.length > bullets.length ? rows : bullets;
}
