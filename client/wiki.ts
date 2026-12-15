export type Article = { title: string; html: string; links: string[] };

type Priority = "urgent" | "background";
type Job = { title: string; priority: Priority; promise: Promise<Article>; resolve: (article: Article) => void; reject: (error: unknown) => void };

const ARTICLE_API = "https://en.wikipedia.org/api/rest_v1/page/html/";
const PAGE_URL = "https://en.wikipedia.org/wiki/";
const REQUEST_GAP = 300;
const RETRY_DELAYS = [700, 1800];
const PREFETCH_DEPTH = 8;
const NON_ARTICLE = /^(Talk|User|Wikipedia|WP|File|MediaWiki|Template|Help|Category|Portal|Draft|Special|Media):/i;

const cache = new Map<string, Article>();
const queued = new Map<string, Job>();
const lanes: Record<Priority, Job[]> = { urgent: [], background: [] };
let draining = false;
let lastRequestAt = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const cleanTitle = (title: string) => title.replace(/_/g, " ").replace(/\s+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());

function articleFromHref(href: string) {
  const match = href.match(/^(?:(?:https?:)?\/\/en\.wikipedia\.org\/wiki\/|\/wiki\/|\.\/)([^?#]+)/);
  if (!match) return null;
  try {
    const title = cleanTitle(decodeURIComponent(match[1]));
    return NON_ARTICLE.test(title) ? null : title;
  } catch { return null; }
}

export function cachedArticle(title: string) {
  return cache.get(cleanTitle(title));
}

/** Waits for a user-initiated request, ahead of anything prefetching. */
export function loadArticle(title: string) {
  return request(cleanTitle(title), "urgent");
}

/** Queues a request in the background. Drops it when the queue is already deep. */
export function prefetchArticle(title: string) {
  const key = cleanTitle(title);
  if (!key || cache.has(key) || queued.has(key) || lanes.background.length >= PREFETCH_DEPTH) return;
  void request(key, "background").catch(() => {});
}

function request(title: string, priority: Priority): Promise<Article> {
  const ready = cache.get(title);
  if (ready) return Promise.resolve(ready);
  const active = queued.get(title);
  if (active) {
    if (priority === "urgent") promote(active);
    return active.promise;
  }
  let resolve!: Job["resolve"], reject!: Job["reject"];
  const promise = new Promise<Article>((res, rej) => { resolve = res; reject = rej; });
  const job: Job = { title, priority, promise, resolve, reject };
  queued.set(title, job);
  lanes[priority].push(job);
  void drain();
  return promise;
}

function promote(job: Job) {
  if (job.priority === "urgent") return;
  lanes.background.splice(lanes.background.indexOf(job), 1);
  job.priority = "urgent";
  lanes.urgent.push(job);
}

async function drain() {
  if (draining) return;
  draining = true;
  try {
    for (let job = lanes.urgent.shift() ?? lanes.background.shift(); job; job = lanes.urgent.shift() ?? lanes.background.shift()) {
      try { job.resolve(await fetchArticle(job.title)); }
      catch (error) { job.reject(error); }
      finally { queued.delete(job.title); }
    }
  } finally {
    draining = false;
  }
}

async function fetchArticle(title: string): Promise<Article> {
  const slug = title.replace(/ /g, "_");
  const response = await fetchArticleHtml(`${ARTICLE_API}${encodeURIComponent(slug)}`);
  if (response.ok) {
    const article = parseArticle(await response.text(), title, slug);
    cache.set(title, article); cache.set(article.title, article);
    return article;
  }
  if (response.status === 404) throw new Error(`Wikipedia has no article called “${title}”.`);
  if (response.status === 429) throw new Error("Wikipedia is rate limiting right now. Wait a moment and try again.");
  throw new Error("Wikipedia couldn't open that article.");
}

async function fetchArticleHtml(url: string) {
  for (let attempt = 0; ; attempt++) {
    await pace();
    const response = await fetch(url);
    if (response.status !== 429 || attempt >= RETRY_DELAYS.length) return response;
    await sleep(RETRY_DELAYS[attempt]);
  }
}

async function pace() {
  const wait = REQUEST_GAP - (Date.now() - lastRequestAt);
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
}

function parseArticle(html: string, title: string, slug: string): Article {
  const document = new DOMParser().parseFromString(html, "text/html");
  const body = document.body;
  if (!body.firstElementChild) throw new Error(`Wikipedia has no article called “${title}”.`);
  const pageUrl = `${PAGE_URL}${encodeURIComponent(slug)}`;
  // Wikipedia wraps every section heading in a `.mw-heading` element; the Parsoid API returns
  // bare headings, so add the wrapper the skin's typography expects.
  for (const heading of body.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    const wrapper = document.createElement("div");
    wrapper.className = `mw-heading mw-heading${heading.tagName[1]}`;
    heading.replaceWith(wrapper);
    wrapper.append(heading);
  }
  const links = new Set<string>();
  for (const link of body.querySelectorAll("a")) {
    const href = link.getAttribute("href") ?? "";
    if (href.startsWith("#")) continue;
    const target = articleFromHref(href);
    link.removeAttribute("title");
    if (target) { link.dataset.article = target; links.add(target); }
    else if (href.startsWith("./")) link.href = new URL(href, pageUrl).href;
    else if (href.startsWith("//")) link.href = `https:${href}`;
    else if (href.startsWith("/")) link.href = new URL(href, "https://en.wikipedia.org").href;
  }
  for (const image of body.querySelectorAll<HTMLImageElement>("img")) {
    image.loading = "lazy"; image.decoding = "async";
    const src = image.getAttribute("src");
    if (src && !src.startsWith("data:")) image.setAttribute("src", new URL(src, pageUrl).href);
    const srcset = image.getAttribute("srcset");
    if (srcset) image.setAttribute("srcset", srcset.split(",").map((candidate) => {
      const [url, ...descriptor] = candidate.trim().split(/\s+/);
      return `${new URL(url, pageUrl).href}${descriptor.length ? ` ${descriptor.join(" ")}` : ""}`;
    }).join(", "));
  }
  return { title: document.title || title, html: body.innerHTML, links: [...links] };
}
