import { SignInWithGoogle, createClient, signOut, useAuth } from "lakebed/client";
import type { ComponentChildren, HTMLAttributes } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type app from "../server/index";
import popular from "../lib/popular.json";
import { THEMES } from "../shared/themes";
import { RACE_CODE_RE, dailyCandidates } from "../shared/daily";
import { checkRun, createOutbox, currentBudget, identityHeaders, noteBudget } from "./sync";
import { packHistory, readHistory } from "./history";
import { RaceHud, RacePage, raceStyles } from "./race";
import { styles } from "./style";
import { ArticleSearch } from "./article-search";
import { ARTICLE_FONTS, DEFAULTS, UI_FONTS, cleanSettings, type Settings } from "./settings-data";
import { SettingsView } from "./settings-view";
import { cachedArticle, cleanTitle, loadArticle, prefetchArticle, type Article } from "./wiki";

const client = createClient<typeof app>();
type Page = "play" | "settings" | "about" | "profile" | "pair" | "run" | "leaderboards" | "race" | "missing";
type Route = { page: Page; from?: string; to?: string; id?: string; date?: string; code?: string };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const encodeTitle = (title: string) => encodeURIComponent(title.replace(/ /g, "_"));
const decodePart = (part: string) => { try { return decodeURIComponent(part); } catch { return ""; } };
function routeFromPath(pathname: string): Route {
  const [head = "", ...rest] = pathname.replace(/\/+$/, "").split("/").slice(1);
  if (!head || head === "index.html" || head === "auth") return { page: "play" };
  if (rest.length === 0 && (head === "settings" || head === "about")) return { page: head };
  if (rest.length === 0 && (head === "account" || head === "profile")) return { page: "profile" };
  if ((head === "leaderboards" || head === "leaderboard") && (rest.length === 0 || (rest.length === 1 && DATE_RE.test(rest[0])))) return { page: "leaderboards", date: rest[0] };
  if (head === "pair" && rest.length === 2) {
    const [from, to] = rest.map((part) => decodePart(part).replace(/_/g, " ").trim());
    if (from && to) return { page: "pair", from, to };
  }
  if (head === "race" && rest.length === 1 && RACE_CODE_RE.test(rest[0])) return { page: "race", code: rest[0] };
  if (head === "run" && rest.length === 1 && decodePart(rest[0])) return { page: "run", id: decodePart(rest[0]) };
  return { page: "missing" };
}
function pathFor(route: Route) {
  switch (route.page) {
    case "play": return "/";
    case "profile": return "/account";
    case "leaderboards": return route.date ? `/leaderboards/${route.date}` : "/leaderboards";
    case "pair": return `/pair/${encodeTitle(route.from ?? "")}/${encodeTitle(route.to ?? "")}`;
    case "run": return `/run/${encodeURIComponent(route.id ?? "")}`;
    case "race": return `/race/${route.code ?? ""}`;
    case "missing": return location.pathname;
    default: return `/${route.page}`;
  }
}
const pairUrl = (from: string, to: string) => new URL(pathFor({ page: "pair", from, to }), location.origin).href;
let navigate: (route: Route) => void = () => {};
function Link({ to, children, ...rest }: { to: Route; children?: ComponentChildren; class?: string; role?: HTMLAttributes<HTMLAnchorElement>["role"]; title?: string; "aria-label"?: string; "aria-current"?: "page" }) {
  return <a {...rest} href={pathFor(to)} onClick={(event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }}>{children}</a>;
}
type Mode = "sprint" | "zen";
type Rules = Settings["rules"];
// Internal ids stay as they were so existing leaderboards keep their keys: "classic" is casual, "nofind" is normal.
const RULES: [Rules, string][] = [["classic", "casual"], ["nofind", "normal"], ["links", "link list"]];
const rulesLabel = (rules: Rules) => RULES.find(([value]) => value === rules)?.[1] ?? "casual";
const runRules = (run: Run): Rules => run.rules ?? "classic";
type Outcome = "finished" | "quit" | "time" | "clicks";
// via: the link clicked, when it redirected to another title. back: a browser-back step rather than a link click.
type Step = { title: string; at: number; via?: string; back?: boolean };
type Run = { id: string; from: string; to: string; mode: Mode; rules?: Rules; startedAt: number; timeMs: number; outcome: Outcome; steps: Step[]; daily?: string; legacy?: boolean; legacyAt?: number; start?: { at: number; token: string } };
type PreparedPair = { from: string; to: string };
const KEY = "wikisprint.lakebed.v1";
const API = "https://en.wikipedia.org/w/api.php";
const descriptions = new Map<string, Promise<string>>();
const DARK_THEMES = new Set(["lamplight", "visited link", "serika dark", "nord", "dracula", "gruvbox dark", "catppuccin mocha", "rose pine", "tokyo night", "one dark", "everforest", "solarized dark", "kanagawa", "terminal", "blackout", "botanical", "ultraviolet", "lagoon", "ember", "blueprint"]);
async function wikiQuery<T>(params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  const response = await fetch(`${API}?${query}`);
  if (!response.ok) throw new Error("Can't reach Wikipedia. Check your connection.");
  return response.json() as Promise<T>;
}
async function description(title: string) {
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
async function checkPair(from: string, to: string) {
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
const choose = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)];
const pairSettingsKey = (settings: Settings) => JSON.stringify([settings.pool, settings.list, settings.listFor, settings.avoidDirect, settings.banned, settings.descriptions]);
const readLocal = (): { runs: Run[]; settings: Settings } => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const runs: Run[] = Array.isArray(value.runs) ? value.runs : [];
    try {
      const stored = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "{}") as Record<string, { broken?: boolean; at?: number }>;
      for (const run of runs) {
        const verdict = stored[run.id];
        if (verdict?.broken) run.legacy = true;
        if (typeof verdict?.at === "number") run.legacyAt = verdict.at;
      }
      localStorage.removeItem(LEGACY_KEY);
    } catch {}
    return { runs, settings: cleanSettings(value.settings) };
  } catch { return { runs: [], settings: DEFAULTS }; }
};
const writeLocal = (runs: Run[], settings: Settings) => { try { localStorage.setItem(KEY, JSON.stringify({ runs: runs.slice(0, 500), settings })); } catch {} };
/** Runs a guest keeps in the database (the server's GUEST_RUNS). */
const GUEST_SERVER_RUNS = 50;
/** Every run from all sources, newest first; a later source wins for the same run id. */
function mergeRuns(...sources: Run[][]): Run[] {
  return [...new Map(sources.flat().map((run) => [run.id, run])).values()].sort((a, b) => b.startedAt - a.startedAt);
}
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
const formatTime = (ms: number, decimals = 1) => (ms / 1000).toFixed(decimals);
const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
// Classic boards keep their original keys; other modes get a prefix so their times never mix.
const rulesPrefix = (rules: Rules) => (rules === "classic" ? "" : `${rules}/`);
const dailyBoard = (date: string, rules: Rules) => `${rulesPrefix(rules)}daily:${date}`;
const pairBoard = (from: string, to: string, rules: Rules) => `${rulesPrefix(rules)}pair:${from}|${to}`;
function boardForRun(run: Run) {
  return run.daily ? dailyBoard(run.daily, runRules(run)) : pairBoard(run.steps[0]?.title ?? run.from, run.steps[run.steps.length - 1]?.title ?? run.to, runRules(run));
}
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
const linkListHtml = (article: Article) => `<p class="link-list-count">${article.links.length.toLocaleString()} links on this page</p><ul class="link-list">${article.links.map((title) => `<li><a href="#" data-article="${escapeHtml(title)}">${escapeHtml(title)}</a></li>`).join("")}</ul>`;
// Outside casual mode, link words are drawn by CSS from a data attribute (see .nf in style.ts). Find in page only
// searches real text, so it can never match a link; the link's aria-label keeps its name for screen readers and
// voice control. Each text node is swapped in place, so formatting inside a link (italics and so on) stays put.
function hideLinkText(root: HTMLElement) {
  for (const link of root.querySelectorAll("a")) {
    const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    const label = link.textContent?.replace(/\s+/g, " ").trim();
    if (!label) continue;
    if (!link.hasAttribute("aria-label")) link.setAttribute("aria-label", label);
    for (const text of texts) {
      if (!text.data.trim()) continue;
      const span = document.createElement("span");
      span.className = "nf";
      span.dataset.t = text.data;
      text.replaceWith(span);
    }
  }
}

function ModeSwitch({ value, onChange, label = "Mode" }: { value: Rules; onChange: (rules: Rules) => void; label?: string }) {
  return <div class="mode-switch" role="group" aria-label={label}>{RULES.map(([rules, name]) => <button type="button" aria-pressed={value === rules} onClick={() => onChange(rules)}>{name}</button>)}</div>;
}
function computeStats(runs: Run[]) {
  const finished = runs.filter((run) => run.outcome === "finished");
  const recentTimes = finished.slice(0, 10).map((run) => run.timeMs).sort((a, b) => a - b);
  const bestByPair = new Map<string, number>();
  const pairCounts = new Map<string, number>();
  for (const run of finished) {
    const key = `${runRules(run)}:${run.from}→${run.to}`;
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    bestByPair.set(key, Math.min(bestByPair.get(key) ?? Infinity, run.timeMs));
  }
  for (const [key, count] of pairCounts) if (count < 2) bestByPair.delete(key);
  const byMode = (value: Mode) => {
    const list = runs.filter((run) => run.mode === value);
    const wins = list.filter((run) => run.outcome === "finished").length;
    return { total: list.length, percent: list.length ? Math.round((wins / list.length) * 100) : 0 };
  };
  return {
    total: runs.length,
    wins: finished.length,
    winRate: runs.length ? Math.round((finished.length / runs.length) * 100) : 0,
    bestTime: finished.length ? Math.min(...finished.map((run) => run.timeMs)) : null,
    bestTimeId: finished.length ? finished.reduce((best, run) => (run.timeMs < best.timeMs ? run : best)).id : null,
    recentMedian: recentTimes.length ? recentTimes[Math.floor(recentTimes.length / 2)] : null,
    bestClicks: finished.length ? Math.min(...finished.map((run) => run.steps.length - 1)) : null,
    ...dailyStreaks(runs),
    bestByPair,
    sprint: byMode("sprint"),
    zen: byMode("zen"),
  };
}
type Stats = ReturnType<typeof computeStats>;
function dailyStreaks(runs: Run[]) {
  const days = [...new Set(runs.filter((run) => run.daily && run.outcome === "finished").map((run) => run.daily as string))].sort();
  let best = 0, current = 0, last = "";
  for (const day of days) {
    const prev = new Date(`${last}T00:00:00Z`);
    prev.setUTCDate(prev.getUTCDate() + 1);
    current = last && dayKey(prev) === day ? current + 1 : 1;
    best = Math.max(best, current);
    last = day;
  }
  const alive = days.includes(dayKey()) || days.includes(dayKey(new Date(Date.now() - 86400000)));
  return { streak: alive ? current : 0, best };
}
function pbCandidates(runs: Run[]): Run[] {
  const finished = runs.filter((run) => run.outcome === "finished");
  const counts = new Map<string, number>();
  const best = new Map<string, Run>();
  for (const run of finished) {
    const key = `${run.from}→${run.to}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const current = best.get(key);
    if (!current || run.timeMs < current.timeMs) best.set(key, run);
  }
  return [...best.entries()].filter(([key]) => (counts.get(key) ?? 0) >= 2).map(([, run]) => run);
}
const LEGACY_KEY = "wikisprint.legacy.v1";
const LEGACY_TTL = 3 * 24 * 60 * 60 * 1000;
type DailyPair = { date: string; from: string; to: string };
const dailyCache = new Map<string, Promise<DailyPair>>();
function dailyPairFor(date: string): Promise<DailyPair> {
  let pending = dailyCache.get(date);
  if (!pending) {
    pending = prepareDailyPair(date);
    dailyCache.set(date, pending);
    pending.catch(() => { if (dailyCache.get(date) === pending) dailyCache.delete(date); });
  }
  return pending;
}
async function prepareDailyPair(date: string): Promise<DailyPair> {
  // The server owns the daily pair (it checks daily runs against it), so ask it first.
  try {
    const response = await fetch(`/api/daily?date=${date}`);
    if (response.ok) {
      const data = await response.json() as { from?: unknown; to?: unknown };
      if (typeof data.from === "string" && typeof data.to === "string") return { date, from: data.from, to: data.to };
    }
  } catch { /* fall back to working it out here, the same way */ }
  for (const [from, to] of dailyCandidates(date, popular as string[])) {
    const [first, last] = await Promise.all([loadArticle(from), loadArticle(to)]);
    if (first.title === last.title || first.links.includes(last.title)) continue;
    return { date, from: first.title, to: last.title };
  }
  throw new Error("Today's daily pair couldn't be prepared.");
}
function pairFromUrl() {
  try {
    const params = new URLSearchParams(location.search);
    const from = (params.get("from") ?? "").trim(), to = (params.get("to") ?? "").trim();
    if (from && to && cleanTitle(from) !== cleanTitle(to)) return { from, to };
  } catch {}
  return { from: "", to: "" };
}
function readList(html: string) {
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
function isDarkColor(color: string) {
  const channels = [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16));
  return channels[0] * .299 + channels[1] * .587 + channels[2] * .114 < 128;
}
function playTone(kind: Settings["clickSound"] | "finish", volume: number) {
  if (kind === "off") return;
  try {
    const context = new AudioContext(), oscillator = context.createOscillator(), gain = context.createGain();
    const frequency = kind === "finish" ? 660 : kind === "tick" ? 900 : kind === "pop" ? 430 : kind === "typewriter" ? 1200 : 520;
    oscillator.type = kind === "pop" || kind === "finish" ? "sine" : "triangle";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(Math.max(.0001, volume / 1000), context.currentTime);
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + (kind === "finish" ? .28 : .07));
    oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + (kind === "finish" ? .3 : .08));
    oscillator.onended = () => void context.close();
  } catch { /* audio is optional */ }
}
const logo = <svg viewBox="0 0 40 24" class="logo" fill="none" aria-hidden="true"><path d="M6 18C10 4 18 4 20 12s10 8 14-6" stroke="var(--main)" stroke-width="3" stroke-linecap="round"/><circle cx="6" cy="18" r="4.5" fill="var(--sub)"/><circle cx="34" cy="6" r="4.5" fill="var(--main)"/></svg>;

export function App() {
  const auth = useAuth();
  const saved = useRef(readLocal());
  const cloud = client.useQuery("myData");
  const clearCloudRuns = client.useMutation("clearRuns");
  const sync = client.useMutation("sync");
  const syncRef = useRef(sync);
  syncRef.current = sync;
  // A signed-in player's history file (see history.ts). key: the file this device's runs include. dirty: runs
  // changed since. base: the runs list last known to match the file, so loading it doesn't count as a change.
  // ready: the file was read (or there is none), so uploading can't lose runs.
  const historyFile = useRef<{ key: string | null; ready: boolean; dirty: boolean; version: number; base: Run[] | null; upload: { key: string; version: number } | null }>({ key: null, ready: false, dirty: false, version: 0, base: null, upload: null });
  const runsRef = useRef<Run[]>([]);
  const cloudRef = useRef<typeof cloud>(undefined);
  const signedInRef = useRef(false);
  // Saves wait here and go out together (see sync.ts): the deploy's daily writes are shared by every player.
  const outbox = useMemo(() => createOutbox((batch) => syncRef.current(batch), {
    pending: () => signedInRef.current && historyFile.current.dirty,
    prepare: prepareHistory,
    sent: historySent,
    failed: (extra) => { if (extra?.history) dropUpload(); },
  }), []);
  const [dailyPlace, setDailyPlace] = useState<{ date: string; rules: Rules; rank: number; total: number } | null>(null);
  const [route, setRoute] = useState<Route>(() => routeFromPath(location.pathname));
  const page = route.page;
  const [settings, setSettings] = useState<Settings>(saved.current.settings);
  const [runs, setRuns] = useState<Run[]>(saved.current.runs);
  runsRef.current = runs;
  const [modeOverride, setModeOverride] = useState<Mode | null>(null);
  const mode = modeOverride ?? settings.defaultMode;
  const [pair, setPair] = useState(pairFromUrl);
  const [dailyPair, setDailyPair] = useState<DailyPair | null>(null);
  const pendingReplay = useRef(false);
  const runStart = useRef<{ at: number; token: string } | null>(null);
  // Races: raceCode is the race on screen or being run; racing holds its code only while that race's run is live.
  const [raceCode, setRaceCode] = useState<string | null>(null);
  const racing = useRef<string | null>(null);
  const [raceRules, setRaceRules] = useState<Rules | null>(null);
  const [raceOffset, setRaceOffset] = useState(0);
  const [raceBusy, setRaceBusy] = useState(false);
  const [raceError, setRaceError] = useState("");
  const raceKey = route.page === "race" ? route.code ?? "" : raceCode ?? "";
  const raceData = client.useQuery("race", raceKey);
  const createRace = client.useMutation("createRace");
  const joinRace = client.useMutation("joinRace");
  const leaveRace = client.useMutation("leaveRace");
  const startRace = client.useMutation("startRace");
  const raceProgress = client.useMutation("raceProgress");
  const raceFinish = client.useMutation("raceFinish");
  const launchedRaces = useRef<Set<string>>(new Set());
  const progressSentAt = useRef(0);
  const progressTimer = useRef<number>();
  const activeRules: Rules = raceRules ?? settings.rules;
  const pairView = route.page === "pair" && route.from && route.to ? { from: route.from, to: route.to } : null;
  const [pairMenuOpen, setPairMenuOpen] = useState(false);
  const dailyBoardData = client.useQuery("leaderboard", dailyPair && pair.from === dailyPair.from && pair.to === dailyPair.to ? dailyBoard(dayKey(), settings.rules) : "");
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [article, setArticle] = useState<Article | null>(null);
  const [desc, setDesc] = useState({ from: "", to: "" });
  const checkingLegacy = useRef<Set<string>>(new Set());
  const pushedLegacy = useRef<Set<string>>(new Set());
  const serverLegacyAt = useRef<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeLeaving, setNoticeLeaving] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [steps, setSteps] = useState<Step[]>([]);
  const [result, setResult] = useState<Run | null>(null);
  const [now, setNow] = useState(Date.now());
  const [runTheme, setRunTheme] = useState<string | null>(null);
  const [systemDark, setSystemDark] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches);
  const [activeContents, setActiveContents] = useState(false);
  const [sections, setSections] = useState<{ id: string; text: string; level: number }[]>([]);
  const activePairSettingsKey = useRef(pairSettingsKey(settings));
  activePairSettingsKey.current = pairSettingsKey(settings);
  // Bumped by every deal, so a slow random deal can't replace a pair picked after it started.
  const dealSeq = useRef(0);
  const articleHost = useRef<HTMLDivElement>(null);
  const preparedPair = useRef<{ key: string; value: PreparedPair } | null>(null);
  const preparingPair = useRef<{ key: string; promise: Promise<PreparedPair> } | null>(null);
  const identityLoaded = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const quitKeyAt = useRef(0);
  const pendingKeyAction = useRef<"new" | "replay">("new");
  const visibleObserver = useRef<IntersectionObserver | null>(null);
  const pageIsDark = settings.pageAppearance === "system" ? systemDark : settings.pageAppearance === "dark";
  const activeThemeName = runTheme && runTheme in THEMES
    ? runTheme
    : settings.pageAppearance === "system"
      ? (pageIsDark ? settings.darkTheme : settings.lightTheme)
      : settings.theme === "custom"
        ? "custom"
        : isDarkColor(THEMES[settings.theme].bg) === pageIsDark
          ? settings.theme
          : (pageIsDark ? settings.darkTheme : settings.lightTheme);
  const palette = activeThemeName === "custom" ? settings.customTheme : THEMES[activeThemeName as keyof typeof THEMES];

  function go(next: Route, replace = false) {
    const path = pathFor(next);
    if (path !== location.pathname || location.search) history[replace ? "replaceState" : "pushState"](null, "", path);
    setPairMenuOpen(false);
    if (pathFor(route) !== path) window.scrollTo(0, 0);
    setRoute(next);
  }
  const setPage = (next: Page) => go({ page: next });
  navigate = go;
  useEffect(() => {
    const label = pairView ? `${pairView.from} → ${pairView.to}` : page === "profile" ? "account" : page === "missing" ? "not found" : page === "race" ? "race" : page === "play" ? "" : page;
    document.title = label ? `${label} · wikisprint` : "wikisprint";
  }, [route]);
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--bg", palette.bg); root.style.setProperty("--alt", palette.alt); root.style.setProperty("--sub", palette.sub);
    root.style.setProperty("--text", palette.text); root.style.setProperty("--main", palette.main); root.style.setProperty("--error", palette.error);
    root.style.setProperty("--font-ui", `'${UI_FONTS[settings.font]}', monospace`); root.style.setProperty("--ui-size", `${settings.fontSize}px`);
    root.style.setProperty("--article-font", ARTICLE_FONTS[settings.articleFont]);
    root.style.setProperty("--article-size", `${settings.articleSize}px`); root.style.setProperty("--article-line", String(settings.articleLine));
    root.style.setProperty("--article-width", settings.articleWidth > 2000 ? "100%" : `${settings.articleWidth}px`);
    const pageScheme = isDarkColor(palette.bg) ? "dark" : "light";
    const articleScheme = settings.articleColors === "light" || settings.articleColors === "dark" ? settings.articleColors : pageScheme;
    root.dataset.scheme = pageScheme;
    root.dataset.article = settings.articleColors; root.dataset.underline = settings.underline; root.dataset.images = settings.images;
    root.dataset.infobox = String(settings.infobox); root.dataset.navboxes = String(settings.navboxes); root.dataset.references = String(settings.references);
    root.dataset.motion = String(settings.motion); root.dataset.articleScheme = articleScheme;
    root.classList.toggle("skin-theme-clientpref-night", articleScheme === "dark");
    root.classList.toggle("skin-theme-clientpref-day", articleScheme !== "dark");
  }, [palette, settings, systemDark]);
  useEffect(() => {
    const active = phase === "running" && page === "play" && !!article;
    const body = document.body;
    body.classList.toggle("mediawiki", active);
    body.classList.toggle("ltr", active);
    body.classList.toggle("sitedir-ltr", active);
    body.classList.toggle("mw-hide-empty-elt", active);
    body.classList.toggle("ns-0", active);
    body.classList.toggle("skin-vector", active);
    body.classList.toggle("skin-vector-2022", active);
    body.classList.toggle("skin--responsive", active);
  }, [phase, page, article]);
  useEffect(() => { const media = matchMedia("(prefers-color-scheme: dark)"); const changed = () => setSystemDark(media.matches); media.addEventListener("change", changed); return () => media.removeEventListener("change", changed); }, []);
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (meta && !meta.content.includes("viewport-fit=cover")) meta.content = `${meta.content}, viewport-fit=cover`;
    const viewport = window.visualViewport;
    const updateTopInset = () => document.documentElement.style.setProperty("--visual-viewport-top", `${Math.max(0, viewport?.offsetTop ?? 0)}px`);
    updateTopInset(); viewport?.addEventListener("resize", updateTopInset); viewport?.addEventListener("scroll", updateTopInset); window.addEventListener("resize", updateTopInset);
    return () => { viewport?.removeEventListener("resize", updateTopInset); viewport?.removeEventListener("scroll", updateTopInset); window.removeEventListener("resize", updateTopInset); };
  }, []);
  useEffect(() => { writeLocal(runs, settings); }, [runs, settings]);
  useEffect(() => { void dailyPairFor(dayKey()).then((daily) => setDailyPair(daily)).catch(() => {}); }, []);
  useEffect(() => { if (pendingReplay.current && page === "play" && phase !== "running" && pair.from && pair.to) { pendingReplay.current = false; void start(); } }, [page, pair, phase]);
  useEffect(() => {
    if (!notice) return;
    setNoticeLeaving(false);
    const leave = window.setTimeout(() => setNoticeLeaving(true), 4200);
    const clear = window.setTimeout(() => setNotice(""), 4500);
    return () => { window.clearTimeout(leave); window.clearTimeout(clear); };
  }, [notice]);
  // Learn the server's write-budget level (and clock offset) up front: it sets how long saves wait.
  useEffect(() => { void serverStamp(); }, []);
  // Send what's waiting when the tab is hidden: the player may be leaving, and the send replaces the timed one.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") void outbox.flush(); };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);
  // Whenever runs change (load, cloud merge, a finished run), recheck PB candidates whose verdict is stale.
  useEffect(() => { void ensureLegacyChecked(pbCandidates(runs)); }, [runs]);
  cloudRef.current = cloud;
  signedInRef.current = auth.isSignedIn;
  useEffect(() => {
    if (!cloud || identityLoaded.current) return;
    identityLoaded.current = true;
    void (async () => {
      const serverRuns = cloud.runs.map((payload) => { try { return JSON.parse(payload) as Run; } catch { return null; } }).filter((run): run is Run => !!run);
      let fileRuns: Run[] = [];
      let fileRead = !cloud.history;
      if (cloud.history) {
        try { fileRuns = await readHistory<Run>(cloud.history.url); fileRead = true; historyFile.current.key = cloud.history.key; }
        catch { /* not readable now: never upload over it (the server would refuse anyway); retried at the next save */ }
      }
      const merged = mergeRuns(fileRuns, serverRuns, saved.current.runs);
      setRuns(merged);
      for (const run of serverRuns) if (typeof run.legacyAt === "number") serverLegacyAt.current.set(run.id, run.legacyAt);
      if (auth.isSignedIn) {
        // Everything goes in the history file. Upload when this device or the database has runs the file lacks.
        const inFile = new Set(fileRuns.map((run) => run.id));
        historyFile.current.base = merged;
        historyFile.current.ready = fileRead;
        if (fileRead && (serverRuns.length > 0 || merged.some((run) => !inFile.has(run.id)))) markHistoryDirty();
      } else {
        // Guests keep their newest runs in the database as a backup; queue only those the server lacks.
        const onServer = new Set(serverRuns.map((run) => run.id));
        outbox.addMissing(merged.slice(0, GUEST_SERVER_RUNS).filter((run) => !onServer.has(run.id)).map((run) => ({ runId: run.id, startedAt: run.startedAt, payload: JSON.stringify(run) })));
      }
      // Settings changed here and not yet sent beat the cloud copy.
      if (outbox.pendingSettings() !== undefined) { /* keep this device's settings */ }
      else if (cloud.settings) {
        try { const synced = cleanSettings(JSON.parse(cloud.settings)); setSettings(synced); }
        catch { /* use local defaults */ }
      } else if (saved.current.settings !== DEFAULTS) outbox.setSettings(JSON.stringify(saved.current.settings));
      outbox.resume();
    })();
  }, [cloud]);
  // A signed-in player's runs changed (a run, a route verdict): the history file needs a new copy.
  useEffect(() => {
    if (!auth.isSignedIn || !historyFile.current.ready || runs === historyFile.current.base) return;
    historyFile.current.base = runs;
    markHistoryDirty();
  }, [runs]);
  useEffect(() => { if (phase !== "running") return; const timer = window.setInterval(() => setNow(Date.now()), 80); const limit = settings.timeLimit ? window.setTimeout(() => end("time", settings.timeLimit * 1000), settings.timeLimit * 1000) : undefined; return () => { clearInterval(timer); if (limit) clearTimeout(limit); }; }, [phase, settings.timeLimit]);
  useEffect(() => {
    if (!article || !articleHost.current) return;
    articleHost.current.innerHTML = activeRules === "links" ? linkListHtml(article) : article.html;
    if (activeRules !== "classic") hideLinkText(articleHost.current);
    scrollRef.current?.scrollTo({ top: 0 });
    setSections([...articleHost.current.querySelectorAll<HTMLElement>("h2[id],h3[id]")].map((heading) => ({ id: heading.id, text: heading.textContent?.trim() ?? "", level: heading.tagName === "H2" ? 2 : 3 })));
    const banned = new Set(settings.banned.map(cleanTitle));
    for (const link of articleHost.current.querySelectorAll<HTMLAnchorElement>("a[data-article]")) {
      link.dataset.target = String(settings.highlightTarget && link.dataset.article === pair.to);
      link.dataset.banned = String(banned.has(cleanTitle(link.dataset.article ?? "")));
      link.onclick = (event) => { event.preventDefault(); void move(link.dataset.article ?? ""); };
    }
    const ahead = article.links.slice(0, settings.prefetchLinks);
    for (const title of ahead) prefetchArticle(title);
    if (settings.prefetchVisible && scrollRef.current) {
      visibleObserver.current?.disconnect();
      visibleObserver.current = new IntersectionObserver((entries, observer) => {
        for (const entry of entries) if (entry.isIntersecting) {
          const title = (entry.target as HTMLElement).dataset.article;
          observer.unobserve(entry.target);
          if (title) prefetchArticle(title);
        }
      }, { root: scrollRef.current });
      for (const link of articleHost.current.querySelectorAll("a[data-article]")) if (!ahead.includes((link as HTMLElement).dataset.article ?? "")) visibleObserver.current.observe(link);
    }
    const onHover = (event: PointerEvent) => {
      if (!settings.prefetchHover || event.pointerType !== "mouse") return;
      const title = (event.target as HTMLElement).closest<HTMLElement>("a[data-article]")?.dataset.article;
      if (title) prefetchArticle(title);
    };
    articleHost.current.addEventListener("pointerover", onHover);
    return () => { visibleObserver.current?.disconnect(); articleHost.current?.removeEventListener("pointerover", onHover); };
  }, [article, pair.to]);
  useEffect(() => {
    setDesc({ from: "", to: "" });
    if (!pair.from || !pair.to || !settings.descriptions) return;
    let active = true;
    const timer = window.setTimeout(() => {
      Promise.all([description(pair.from), description(pair.to)])
        .then(([from, to]) => { if (active) setDesc({ from, to }); })
        .catch(() => {});
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [pair.from, pair.to, settings.descriptions]);
  useEffect(() => {
    if (page !== "play" || phase !== "idle" || pair.from) return;
    void deal();
  }, [pair.from, phase, page]);
  useEffect(() => {
    if (page !== "play" || phase === "running" || !pair.from || !pair.to) return;
    void warmNextPair(settings).catch(() => {});
  }, [page, phase, pair.from, pair.to, pairSettingsKey(settings)]);
  useEffect(() => {
    if (!pairMenuOpen) return;
    const onDown = (event: MouseEvent) => { if (!(event.target as HTMLElement).closest(".pair-menu")) setPairMenuOpen(false); };
    const onEsc = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopImmediatePropagation(); setPairMenuOpen(false); } };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onEsc, true);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onEsc, true); };
  }, [pairMenuOpen]);
  useEffect(() => {
    if (page !== "race" || !route.code) return;
    setRaceCode(route.code); setRaceError("");
    void serverStamp().then((stamp) => { if (stamp) setRaceOffset(stamp.offset); });
  }, [page, route.code]);
  useEffect(() => {
    if (page !== "race" || !raceData || !raceData.startsAt || !raceData.joined || phase === "running") return;
    if (raceData.racers.find((racer) => racer.me)?.status !== "racing" || launchedRaces.current.has(raceData.code)) return;
    void loadArticle(raceData.from).catch(() => {}); void loadArticle(raceData.to).catch(() => {});
    const race = raceData, offset = raceOffset;
    const timer = window.setTimeout(() => { launchedRaces.current.add(race.code); void launchRace(race, offset); }, Math.max(0, race.startsAt! - offset - Date.now()));
    return () => window.clearTimeout(timer);
  }, [page, raceData, raceOffset, phase]);
  // Find guard: outside casual mode, block every find shortcut and hide the article whenever the page loses focus.
  // The browser's own find bar (opened from its menu, a toolbar or devtools) takes focus away from the page, so it
  // can only ever search a hidden article, and hidden text never matches.
  const guardFind = phase === "running" && activeRules !== "classic";
  const [shielded, setShielded] = useState(false);
  useEffect(() => {
    if (!guardFind) { setShielded(false); return; }
    const check = () => setShielded(document.hidden || !document.hasFocus());
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      const typing = (event.target as HTMLElement | null)?.matches?.("input, textarea, select") ?? false;
      const find = (mod && (key === "f" || key === "g")) || key === "f3" || (!typing && !mod && !event.altKey && (key === "/" || key === "'"));
      if (!find) return;
      event.preventDefault(); event.stopImmediatePropagation();
      setNotice(`find in page is off in ${rulesLabel(activeRules)} mode.`);
    };
    check();
    const poll = window.setInterval(check, 150);
    window.addEventListener("blur", check); window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("keydown", onKey, true);
    return () => {
      clearInterval(poll);
      window.removeEventListener("blur", check); window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [guardFind, activeRules]);
  const wasShielded = useRef(false);
  useEffect(() => {
    if (shielded) document.documentElement.dataset.findShield = "on";
    else delete document.documentElement.dataset.findShield;
    // Coming back from a lost focus: take the article out of the page and put the same nodes straight back. That
    // drops any match or highlight a browser find bar kept, while scroll position, click handlers and images stay.
    const host = articleHost.current, scroller = scrollRef.current;
    if (wasShielded.current && !shielded && host && scroller) {
      const top = scroller.scrollTop;
      const nodes = [...host.childNodes];
      host.replaceChildren();
      host.append(...nodes);
      scroller.scrollTop = top;
    }
    wasShielded.current = shielded;
  }, [shielded]);
  useEffect(() => {
    if (guardFind) document.documentElement.dataset.findGuard = "on";
    else delete document.documentElement.dataset.findGuard;
  }, [guardFind]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.matches("input, textarea, select");
      if (page === "pair" && phase !== "running") {
        if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === "Escape") { event.preventDefault(); setPage("play"); }
        else if (event.key === "Enter" && pairView) { event.preventDefault(); startPair(pairView.from, pairView.to); }
        return;
      }
      if (page !== "play" && phase !== "running") return;
      if (event.key.toLowerCase() === "z" && !typing && phase !== "running") { setModeOverride((current) => (current ?? settings.defaultMode) === "zen" ? "sprint" : "zen"); return; }
      if (settings.newPairKey !== "off" && event.key.toLowerCase() === settings.newPairKey && !typing) {
        event.preventDefault();
        const action = event.shiftKey ? "replay" : "new";
        if (phase === "running" && settings.confirmQuit && Date.now() - quitKeyAt.current > 1200) { quitKeyAt.current = Date.now(); pendingKeyAction.current = action; setNotice(`press ${event.shiftKey ? "shift + " : ""}${settings.newPairKey} again to ${action === "replay" ? "replay" : "quit"}`); return; }
        if (phase === "running") { const wasRace = !!racing.current; const replay = !wasRace && (event.shiftKey || pendingKeyAction.current === "replay"); pendingKeyAction.current = "new"; end("quit", undefined, undefined, false); if (wasRace) return; if (replay) window.setTimeout(() => void start(), 0); else if (mode === "zen") window.setTimeout(() => void deal(), 30); }
        else if (phase === "done" && event.shiftKey) void start();
        else void deal();
        return;
      }
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Enter" && phase === "idle") { event.preventDefault(); void start(); }
      if (event.key === "Enter" && phase === "done") { event.preventDefault(); void deal(); }
      if (event.key === "Escape" && phase === "done") { event.preventDefault(); void deal(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, pair, article, steps, mode, settings, page, pairView]);

  // One guard entry while a run is live, so the browser's back button steps back in the run instead of leaving it.
  const guarded = useRef(false);
  useEffect(() => {
    if (phase !== "running") {
      if (guarded.current) { guarded.current = false; if (history.state?.wikisprintRun) history.back(); }
      const onPop = () => { setPairMenuOpen(false); setRoute(routeFromPath(location.pathname)); };
      window.addEventListener("popstate", onPop); return () => window.removeEventListener("popstate", onPop);
    }
    if (!history.state?.wikisprintRun) history.pushState({ wikisprintRun: true }, "", location.href);
    guarded.current = true;
    const onPop = () => { history.pushState({ wikisprintRun: true }, "", location.href); if (settings.back && steps.length > 1) void move(steps[steps.length - 2].title, true); };
    window.addEventListener("popstate", onPop); return () => window.removeEventListener("popstate", onPop);
  }, [phase, steps, settings.back]);

  async function preparePair(forSettings: Settings): Promise<PreparedPair> {
    const listTitles = forSettings.pool === "list" ? readList((await loadArticle(forSettings.list)).html) : null;
    if (listTitles && listTitles.length < 2) throw new Error(`Couldn't find enough articles on “${forSettings.list}”. Choose another list in settings.`);
    const widePool = forSettings.pool === "wide" ? await fetch("/pools/wide.json").then((r) => r.json() as Promise<string[]>) : null;
    const sourceFor = (end: "start" | "target") => forSettings.pool === "list" && forSettings.listFor !== "both" && forSettings.listFor !== end ? popular as string[] : listTitles;
    for (let attempt = 0; attempt < 10; attempt++) {
      let from: string, to: string;
      if (forSettings.pool === "anything") {
        const random = await wikiQuery<{ query: { random: { title: string }[] } }>({ action: "query", list: "random", rnnamespace: "0", rnminsize: "4000", rnlimit: "2" });
        [from, to] = random.query.random.map((entry) => entry.title);
      } else {
        const firstPool = sourceFor("start") ?? widePool ?? popular as string[];
        const secondPool = sourceFor("target") ?? widePool ?? popular as string[];
        from = choose(firstPool); to = choose(secondPool.filter((title) => title !== from));
      }
      if (forSettings.banned.some((name) => cleanTitle(name) === cleanTitle(from) || cleanTitle(name) === cleanTitle(to))) continue;
      const checked = await checkPair(from, to);
      if (!checked || (forSettings.avoidDirect && checked.direct)) continue;
      // Warm the start article so pressing start opens it straight away.
      prefetchArticle(checked.from);
      return { from: checked.from, to: checked.to };
    }
    throw new Error("Couldn't find a pair under these settings. Try another article pool or turn off one-click filtering.");
  }
  function warmNextPair(forSettings: Settings) {
    const key = pairSettingsKey(forSettings);
    if (preparedPair.current?.key === key) return Promise.resolve(preparedPair.current.value);
    if (preparingPair.current?.key === key) return preparingPair.current.promise;
    const promise = preparePair(forSettings).then((value) => {
      if (activePairSettingsKey.current === key) preparedPair.current = { key, value };
      return value;
    }).finally(() => { if (preparingPair.current?.promise === promise) preparingPair.current = null; });
    preparingPair.current = { key, promise };
    return promise;
  }
  async function deal() {
    pendingReplay.current = false;
    const key = pairSettingsKey(settings);
    const seq = ++dealSeq.current;
    setNotice(""); setResult(null); setPhase("idle"); setArticle(null);
    const ready = preparedPair.current?.key === key ? Promise.resolve(preparedPair.current.value) : warmNextPair(settings);
    if (!preparedPair.current?.key || preparedPair.current.key !== key) setLoading(true);
    try {
      const next = await ready;
      if (activePairSettingsKey.current !== key || dealSeq.current !== seq) { setLoading(false); return; }
      preparedPair.current = null;
      setPair({ from: next.from, to: next.to });
      setLoading(false);
      void warmNextPair(settings).catch(() => {});
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Couldn't choose a pair.");
      setLoading(false);
    }
  }
  async function dealDaily() {
    const seq = ++dealSeq.current;
    setNotice(""); setResult(null); setPhase("idle"); setArticle(null); setLoading(false);
    try {
      const daily = dailyPair?.date === dayKey() ? dailyPair : await dailyPairFor(dayKey());
      if (dealSeq.current !== seq) return;
      setDailyPair(daily);
      setPair({ from: daily.from, to: daily.to });
    } catch { setNotice("Today's daily pair couldn't be prepared. Try again in a bit."); }
  }
  const challengeUrl = (from = pair.from, to = pair.to) => pairUrl(from, to);
  async function copyText(text: string, message: string) {
    try { await navigator.clipboard.writeText(text); setNotice(message); }
    catch { setNotice(text); }
  }
  function markHistoryDirty() {
    historyFile.current.dirty = true;
    historyFile.current.version++;
    outbox.poke(currentBudget().flushMs);
  }
  /** Uploads a new history file for the next sync. If another device saved a newer one, merges it in first. */
  async function prepareHistory(): Promise<Record<string, unknown> | null> {
    if (!signedInRef.current || !historyFile.current.ready || !historyFile.current.dirty) return null;
    const current = cloudRef.current?.history ?? null;
    if (!current) historyFile.current.key = null;
    else if (current.key !== historyFile.current.key) {
      const theirs = await readHistory<Run>(current.url);
      const merged = mergeRuns(theirs, runsRef.current);
      runsRef.current = merged;
      historyFile.current.base = merged;
      setRuns(merged);
      historyFile.current.key = current.key;
    }
    const all = runsRef.current;
    const version = historyFile.current.version;
    const uploaded = await client.storage.upload(await packHistory(all));
    historyFile.current.upload = { key: uploaded.key, version };
    return { history: { key: uploaded.key, url: uploaded.url, count: all.length, replaces: historyFile.current.key } };
  }
  function historySent(result: unknown, extra: Record<string, unknown> | null) {
    const upload = historyFile.current.upload;
    if (!extra?.history || !upload) return;
    historyFile.current.upload = null;
    if ((result as { history?: unknown } | null)?.history === "ok") {
      const old = historyFile.current.key;
      historyFile.current.key = upload.key;
      if (old && old !== upload.key) void client.storage.delete(old).catch(() => {});
      if (historyFile.current.version === upload.version) historyFile.current.dirty = false;
    } else {
      // Another device saved first. Drop this upload; the next send reads their file, merges, and uploads again.
      void client.storage.delete(upload.key).catch(() => {});
      outbox.poke(5_000);
    }
  }
  function dropUpload() {
    const upload = historyFile.current.upload;
    historyFile.current.upload = null;
    if (upload) void client.storage.delete(upload.key).catch(() => {});
  }
  function clearAllRuns() {
    const none: Run[] = [];
    setRuns(none);
    outbox.clearRuns();
    historyFile.current = { key: null, ready: historyFile.current.ready, dirty: false, version: historyFile.current.version + 1, base: none, upload: null };
    void clearCloudRuns().then((key) => { if (key) void client.storage.delete(key).catch(() => {}); }).catch(() => {});
  }
  async function ensureLegacyChecked(candidates: Run[]) {
    for (const run of candidates) {
      if (checkingLegacy.current.has(run.id)) continue;
      const fresh = typeof run.legacyAt === "number" && Date.now() - run.legacyAt < LEGACY_TTL;
      if (fresh) {
        // Push a verdict only once the cloud copy is known, and only if the cloud copy is older.
        const known = serverLegacyAt.current.get(run.id) ?? 0;
        if (identityLoaded.current && known < (run.legacyAt as number) && !pushedLegacy.current.has(run.id)) { pushedLegacy.current.add(run.id); outbox.addVerdict({ runId: run.id, broken: !!run.legacy, at: run.legacyAt as number }); }
        continue;
      }
      checkingLegacy.current.add(run.id);
      let broken: boolean | null = null;
      for (let i = 0; i < run.steps.length - 1; i++) {
        try {
          const article = cachedArticle(run.steps[i].title) ?? await loadArticle(run.steps[i].title);
          if (!article.links.includes(run.steps[i + 1].title)) { broken = true; break; }
        } catch { broken = null; break; }
        broken = false;
      }
      checkingLegacy.current.delete(run.id);
      if (broken === null) continue;
      const at = Date.now();
      setRuns((prev) => prev.map((candidate) => (candidate.id === run.id ? { ...candidate, legacy: broken ? true : undefined, legacyAt: at } : candidate)));
      outbox.addVerdict({ runId: run.id, broken, at });
    }
  }
  const legacyRuns = useMemo(() => new Set(runs.filter((run) => run.legacy).map((run) => run.id)), [runs]);
  function startPair(from: string, to: string) {
    pendingReplay.current = true;
    setPair({ from, to });
    setResult(null);
    setPhase("idle");
    setArticle(null);
    setPage("play");
  }
  function replayRun(run: Run) {
    pendingReplay.current = true;
    setModeOverride(run.mode);
    if (runRules(run) !== settings.rules) update("rules", runRules(run));
    setPair({ from: run.steps[0]?.title ?? run.from, to: run.steps[run.steps.length - 1]?.title ?? run.to });
    setResult(null);
    setPhase("idle");
    setArticle(null);
    setPage("play");
    document.documentElement.classList.remove("in-run");
  }
  async function start() {
    if (!pair.from || !pair.to || loading) return;
    setLoading(true);
    try {
      const first = await loadArticle(pair.from);
      const last = await loadArticle(pair.to);
      if (first.title === last.title) throw new Error("Choose two different articles.");
      if (settings.randomTheme !== "off") {
        const available = Object.keys(THEMES).filter((name) => name !== runTheme && (settings.randomTheme === "any" || DARK_THEMES.has(name) === (settings.randomTheme === "dark")));
        setRunTheme(choose(available));
      } else setRunTheme(null);
      const stamp = await serverStamp();
      runStart.current = stamp?.token ? { at: stamp.now, token: stamp.token } : null;
      const time = Date.now(); setStartedAt(time); setSteps([{ title: first.title, at: 0 }]); setArticle(first); setPhase("running"); setPage("play");
      document.documentElement.classList.add("in-run");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Couldn't open that article."); }
    setLoading(false);
  }
  async function move(title: string, back = false) {
    if (phase !== "running" || loading || !title) return;
    if (settings.banned.some((name) => cleanTitle(name) === cleanTitle(title))) { setNotice(`${title} is on your banned list.`); return; }
    setLoading(true);
    try {
      const next = await loadArticle(title);
      if (settings.clickSound !== "off") playTone(settings.clickSound, settings.volume);
      const step: Step = { title: next.title, at: Date.now() - startedAt, ...(back ? { back: true } : cleanTitle(title) !== next.title ? { via: cleanTitle(title) } : {}) };
      const nextSteps = [...steps, step]; setSteps(nextSteps); setArticle(next);
      if (racing.current && next.title !== pair.to) sendRaceProgress(racing.current, nextSteps.length - 1, next.title);
      if (next.title === pair.to) end("finished", Date.now() - startedAt, nextSteps);
      else if (settings.clickLimit && nextSteps.length - 1 >= settings.clickLimit) end("clicks", Date.now() - startedAt, nextSteps);
      else for (const ahead of next.links.slice(0, settings.prefetchLinks)) prefetchArticle(ahead);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Couldn't open that article."); }
    setLoading(false);
  }
  function end(outcome: Outcome, timeMs = Date.now() - startedAt, finalSteps = steps, autoNext = true) {
    if (phase !== "running") return;
    const run: Run = { id: crypto.randomUUID(), from: pair.from, to: pair.to, mode, startedAt, timeMs: Math.round(timeMs), outcome, steps: finalSteps, rules: activeRules, ...(runStart.current ? { start: runStart.current } : {}), ...(dailyPair?.date === dayKey() && pair.from === dailyPair.from && pair.to === dailyPair.to ? { daily: dailyPair.date } : {}) };
    const nextRuns = [run, ...runs]; setRuns(nextRuns); setResult(run); setPhase("done"); setArticle(null); setNotice(""); document.documentElement.classList.remove("in-run");
    void saveFinishedRun(run);
    if (outcome === "finished" && settings.finishSound) playTone("finish", settings.volume);
    const code = racing.current;
    if (code) {
      racing.current = null;
      window.clearTimeout(progressTimer.current);
      setRaceRules(null);
      void raceFinish(code, outcome, JSON.stringify(run)).catch((error) => setNotice(error instanceof Error ? error.message : "Couldn't report your finish to the race."));
      go({ page: "race", code });
      return;
    }
    if (mode === "zen" && autoNext) { window.setTimeout(() => void deal(), 30); }
  }
  /** Judges a run on the server (no write), shows the verdict, and queues the save. */
  async function saveFinishedRun(run: Run) {
    const payload = JSON.stringify(run);
    const base = { runId: run.id, startedAt: run.startedAt, payload };
    if (run.outcome !== "finished") { outbox.addRun(base, false); return; }
    const check = await checkRun(run.id, payload);
    if (!check?.ranked || !check.finish || !check.boards) {
      if (check?.reason) setNotice(check.reason);
      outbox.addRun(base, false);
      return;
    }
    // Show where the run placed now; the board itself catches up when the outbox sends.
    const daily = check.places?.find((place) => place.board.includes("daily:"));
    if (daily?.rank && run.daily) setDailyPlace({ date: run.daily, rules: runRules(run), rank: daily.rank, total: daily.total });
    outbox.addRun({ ...base, finish: check.finish, boards: check.boards }, !!check.urgent);
  }
  /** Progress goes out at most as often as the server's budget allows (the latest state wins), or not at all when writes run short. */
  function sendRaceProgress(code: string, clicks: number, current: string) {
    window.clearTimeout(progressTimer.current);
    const gap = currentBudget().progressGapMs;
    if (gap === null) return;
    const send = () => { progressSentAt.current = Date.now(); void raceProgress(code, clicks, current).catch(() => {}); };
    const wait = progressSentAt.current + gap - Date.now();
    if (wait <= 0) send(); else progressTimer.current = window.setTimeout(() => { if (racing.current === code) send(); }, wait);
  }
  async function newRace(from: string, to: string, rules: Rules = settings.rules) {
    if (!from.trim() || !to.trim() || raceBusy) return;
    setRaceBusy(true); setRaceError("");
    try {
      const [first, last] = await Promise.all([loadArticle(from), loadArticle(to)]);
      if (first.title === last.title) throw new Error("Choose two different articles.");
      const code = await createRace(first.title, last.title, rules);
      go({ page: "race", code });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Couldn't create the race."); }
    setRaceBusy(false);
  }
  async function raceAction(action: () => Promise<unknown>) {
    setRaceBusy(true); setRaceError("");
    try { await action(); } catch (error) { setRaceError(error instanceof Error ? error.message : "Something went wrong."); }
    setRaceBusy(false);
  }
  async function launchRace(race: NonNullable<typeof raceData>, offset: number) {
    if (racing.current || phase === "running") return;
    try {
      const [first, last] = await Promise.all([loadArticle(race.from), loadArticle(race.to)]);
      const stamp = await serverStamp();
      runStart.current = stamp?.token ? { at: stamp.now, token: stamp.token } : null;
      racing.current = race.code;
      progressSentAt.current = 0;
      setRaceCode(race.code);
      setRaceRules(race.rules as Rules);
      setRunTheme(null);
      setResult(null);
      setPair({ from: first.title, to: last.title });
      // Everyone's clock starts at the shared server start time, so a late arrival's timer is already running.
      setStartedAt(race.startsAt! - offset);
      setSteps([{ title: first.title, at: 0 }]); setArticle(first); setPhase("running"); go({ page: "play" });
      document.documentElement.classList.add("in-run");
    } catch (error) { launchedRaces.current.delete(race.code); setRaceError(error instanceof Error ? error.message : "Couldn't open the race's start article."); }
  }
  function update(key: keyof Settings, value: unknown) {
    setSettings((current) => {
      const extra: Partial<Settings> = {};
      if (key === "pageAppearance" && value !== "system" && current.theme !== "custom") {
        const wantDark = value === "dark";
        if (DARK_THEMES.has(current.theme) !== wantDark) extra.theme = wantDark ? current.darkTheme : current.lightTheme;
      } else if (key === "theme" && value !== "custom") {
        if (DARK_THEMES.has(String(value))) extra.darkTheme = value as Settings["darkTheme"];
        else extra.lightTheme = value as Settings["lightTheme"];
      }
      const next = { ...current, [key]: value, ...extra } as Settings;
      outbox.setSettings(JSON.stringify(next));
      return next;
    });
    if (["pool", "list", "listFor", "avoidDirect", "banned", "descriptions"].includes(key)) preparedPair.current = null;
    if (["pool", "list", "listFor", "avoidDirect", "banned"].includes(key)) setPair({ from: "", to: "" });
  }
  const currentTime = phase === "running" ? Math.max(0, now - startedAt) : 0;
  // The board's own copy lags until the outbox sends, so a better place from the finish check wins meanwhile.
  const boardMine = dailyBoardData?.mine ?? null;
  const freshPlace = dailyPlace && dailyPlace.date === dayKey() && dailyPlace.rules === settings.rules ? dailyPlace : null;
  const dailyRank = freshPlace && (!boardMine || freshPlace.rank < boardMine.rank) ? freshPlace : boardMine;
  const stats = useMemo(() => computeStats(runs), [runs]);
  if (auth.isLoading) return <main class="loading-state">wikisprint</main>;
  const zen = page === "play" && mode === "zen" && phase !== "running";
  return <div class={`app-shell ${zen || phase === "running" ? "bare-shell" : ""}`}>
    <style>{styles + raceStyles}</style>
    {!zen && phase !== "running" && <header class="topbar">
      <Link class="brand" to={{ page: "play" }} aria-label="wikisprint home">{logo}<span>wikisprint</span></Link>
      <nav aria-label="Main navigation">
        <Link class="nav-button" to={{ page: "play" }} aria-current={page === "play" ? "page" : undefined}>play</Link>
        <Link class="nav-button" to={{ page: "leaderboards" }} aria-current={page === "leaderboards" ? "page" : undefined}>leaderboards</Link>
        <Link class="nav-button" to={{ page: "settings" }} aria-current={page === "settings" ? "page" : undefined}>settings</Link>
        <Link class="nav-button" to={{ page: "about" }} aria-current={page === "about" ? "page" : undefined}>about</Link>
      <button class="nav-button zen-toggle" aria-pressed={mode === "zen"} onClick={() => setModeOverride(mode === "zen" ? "sprint" : "zen")}>zen mode</button>
      </nav>
      <Link class="nav-button account-link" to={{ page: "profile" }} aria-current={page === "profile" ? "page" : undefined}>{auth.isSignedIn ? (auth.displayName || "profile") : "account"}</Link>
    </header>}
    {notice && <div key="notice" class={`toast${noticeLeaving ? " toast-leaving" : ""}`} role="status" aria-live="polite"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5h.01"/></svg><span>{notice}</span></div>}
    {phase === "running" && page === "play" && article ? <div class="run-screen">
      {settings.hudPosition === "top" && runBar(settings, pair, steps, desc, currentTime, sections, activeContents, setActiveContents, end)}
      {racing.current && raceData && raceData.code === racing.current && <RaceHud race={raceData} />}
      <div class="article-stage">
        {shielded && <div class="find-shield" role="status"><strong>article hidden</strong><span>The page lost focus, so the article is hidden until you come back. Find in page is off in {rulesLabel(activeRules)} mode. The timer is still running.</span></div>}
        {settings.contents && <aside class={`contents-sidebar ${activeContents ? "contents-open" : ""}`}><button class="contents-close" onClick={() => setActiveContents(false)}>close</button><nav aria-label="Article contents"><button onClick={() => scrollRef.current?.scrollTo({ top: 0 })}>top</button>{sections.map((section) => <button class={section.level === 3 ? "nested-section" : ""} onClick={() => articleHost.current?.querySelector(`#${CSS.escape(section.id)}`)?.scrollIntoView()}>{section.text}</button>)}</nav></aside>}
        <div class="article-scroll" ref={scrollRef} aria-label="Article"><article class="wiki-page wiki-article"><main id="content" class="mw-body"><header class="mw-body-header vector-page-titlebar no-font-mode-scale"><h1 id="firstHeading" class="firstHeading mw-first-heading"><span class="mw-page-title-main">{article.title}</span></h1></header><div id="bodyContent" class="vector-body" aria-labelledby="firstHeading"><div id="mw-content-text" class="mw-body-content"><div class="wiki-body mw-content-ltr mw-parser-output" lang="en" dir="ltr" ref={articleHost}/></div></div></main><p class="article-credit">From Wikipedia, CC BY-SA 4.0.</p></article></div>
      </div>
      {settings.hudPosition === "bottom" && runBar(settings, pair, steps, desc, currentTime, sections, activeContents, setActiveContents, end)}
    </div> : page === "play" ? <main class={`play-area ${zen ? "zen-area" : ""}`}>
      {zen && <button class="zen-label" onClick={() => setModeOverride("sprint")} title="Leave zen mode (z)">zen mode</button>}
      {phase === "done" && result && <p class="last-result"><strong>{result.from}</strong> to <strong>{result.to}</strong> · {result.outcome === "finished" ? "in" : "failed after"} <em>{formatTime(result.timeMs, settings.timerDecimals)}s</em> · {plural(result.steps.length - 1, "click")}{result.daily ? " · daily" : ""}{runRules(result) !== "classic" ? ` · ${rulesLabel(runRules(result))}` : ""}</p>}
      {phase === "done" && result && <div class="result-actions"><button class="plain-button" disabled={loading} onClick={() => void start()}>replay</button><button class="plain-button" onClick={() => void copyText(`${result.from} → ${result.to} · ${formatTime(result.timeMs, settings.timerDecimals)}s · ${result.steps.length - 1} clicks\n${challengeUrl(result.from, result.to)}`, "Result copied.")}>copy result</button><button class="plain-button" onClick={() => void copyText(challengeUrl(result.from, result.to), "Challenge link copied.")}>copy link</button><Link class="plain-button" to={{ page: "pair", from: result.steps[0]?.title ?? result.from, to: result.steps[result.steps.length - 1]?.title ?? result.to }}>pair page</Link><Link class="plain-button" to={{ page: "run", id: result.id }}>run page</Link><button class="plain-button" disabled={raceBusy} onClick={() => void newRace(result.steps[0]?.title ?? result.from, result.to, runRules(result))}>race a friend</button></div>}
      {dailyPair && pair.from === dailyPair.from && pair.to === dailyPair.to && <p class="daily-line">daily pair{stats.streak ? ` · ${stats.streak}-day streak` : ""}{dailyRank ? ` · ranked #${dailyRank.rank} of ${dailyRank.total}` : ""}</p>}
      {phase === "done" && result && settings.optimalRoute && <RouteGraph key={result.id} result={result} legacyBroken={legacyRuns.has(result.id)} ensureLegacy={(run) => void ensureLegacyChecked([run])} />}
      {phase === "done" && result && result.outcome === "finished" && <Leaderboard board={boardForRun(result)} heading={result.daily ? "daily leaderboard" : "pair leaderboard"} decimals={settings.timerDecimals} />}
      <section class="pair-picker" aria-label="Choose articles">
        {!zen && <div class="play-mode-bar"><ModeSwitch value={settings.rules} onChange={(rules) => update("rules", rules)} /></div>}
        <div class="pair-end"><span class="side-label">from</span><div class="title-wrap"><ArticleSearch label="Start article" placeholder="start article" value={pair.from} onInput={(value) => setPair((p) => ({ ...p, from: value }))} onPick={(title) => setPair((p) => ({ ...p, from: title }))} onEnter={() => void start()}/><p class="byline">{settings.descriptions ? desc.from : ""}</p></div></div>
        <div class="pair-end"><span class="side-label">to</span><div class="title-wrap"><ArticleSearch inputClass="target-input" label="Target article" placeholder="target article" value={pair.to} onInput={(value) => setPair((p) => ({ ...p, to: value }))} onPick={(title) => setPair((p) => ({ ...p, to: title }))} onEnter={() => void start()}/><p class="byline">{settings.descriptions ? desc.to : ""}</p></div></div>
        <div class="pair-actions"><button class="button primary" disabled={loading} onClick={() => void start()}>{mode === "zen" ? "go" : "start"} <span aria-hidden>→</span></button><button class="plain-button" onClick={() => void deal()}>{mode === "zen" ? "skip" : "random"}</button><button class="plain-button" onClick={() => void dealDaily()}>daily</button><div class="pair-menu"><button class="plain-button menu-toggle" aria-label="More options for this pair" aria-haspopup="menu" aria-expanded={pairMenuOpen} onClick={() => setPairMenuOpen((open) => !open)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></svg></button>{pairMenuOpen && <div class="pair-menu-list" role="menu">{pair.from.trim() && pair.to.trim() ? <Link role="menuitem" to={{ page: "pair", from: pair.from.trim(), to: pair.to.trim() }}>pair page</Link> : <button role="menuitem" disabled>pair page</button>}<button role="menuitem" disabled={!pair.from || !pair.to} onClick={() => { setPairMenuOpen(false); void copyText(challengeUrl(), "Challenge link copied."); }}>copy link</button><button role="menuitem" disabled={!pair.from || !pair.to || raceBusy} onClick={() => { setPairMenuOpen(false); void newRace(pair.from, pair.to); }}>race a friend</button></div>}</div></div>
      </section>
      {settings.keyHints && <p class="key-hints"><kbd>enter</kbd> {mode === "zen" ? "go" : "start"}{settings.newPairKey !== "off" && <span><kbd>{settings.newPairKey}</kbd> random pair</span>}<span><kbd>z</kbd> {mode === "zen" ? "sprint" : "zen mode"}</span></p>}
    </main> : null}
    {page === "settings" && phase !== "running" && <SettingsView settings={settings} onChange={update} onReplaceSettings={(next) => { preparedPair.current = null; preparingPair.current = null; setSettings(next); setPair({ from: "", to: "" }); outbox.setSettings(JSON.stringify(next)); }} onClearRuns={clearAllRuns}/>} 
    {page === "pair" && phase !== "running" && pairView && <PairPage key={`${pairView.from}|${pairView.to}`} from={pairView.from} to={pairView.to} runs={runs} decimals={settings.timerDecimals} dailyPair={dailyPair} legacyRuns={legacyRuns} rules={settings.rules} onRules={(rules) => update("rules", rules)} onStart={startPair} onRace={(from, to) => void newRace(from, to)} onCopy={(from, to) => void copyText(pairUrl(from, to), "Pair link copied.")} />}
    {page === "run" && phase !== "running" && <RunPage run={runs.find((run) => run.id === route.id) ?? null} loaded={!!cloud} legacyBroken={legacyRuns.has(route.id ?? "")} decimals={settings.timerDecimals} ensureLegacy={(run) => void ensureLegacyChecked([run])} onReplay={replayRun} />}
    {page === "race" && phase !== "running" && <RacePage race={raceKey ? raceData : null} offset={raceOffset} decimals={settings.timerDecimals} busy={raceBusy} error={raceError}
      onJoin={() => void raceAction(() => joinRace(raceKey))}
      onLeave={() => void raceAction(async () => { await leaveRace(raceKey); setRaceCode(null); go({ page: "play" }); })}
      onStart={() => void raceAction(() => startRace(raceKey))}
      onCopyLink={() => void copyText(new URL(pathFor({ page: "race", code: raceKey }), location.origin).href, "Race link copied.")}
      onPlayAgain={raceData ? () => void newRace(raceData.from, raceData.to, raceData.rules as Rules) : undefined} />}
    {page === "leaderboards" && phase !== "running" && <LeaderboardsPage initialRules={settings.rules} date={route.date} runs={runs} decimals={settings.timerDecimals} />}
    {page === "missing" && phase !== "running" && <main class="content-page"><h1>not found</h1><p>There's nothing at <code>{location.pathname}</code>.</p><p><Link to={{ page: "play" }}>back to play</Link></p></main>}
    {page === "about" && phase !== "running" && <main class="content-page"><h1>about</h1><p>Wikipedia speedrunning. Get from one article to another using only links, as fast as you can.</p><p>Choose your start and target, then follow links in Wikipedia until you reach it. Your time and route are saved automatically.</p><p><a href="https://en.wikipedia.org/wiki/Wikipedia:Vital_articles/Level_3" target="_blank" rel="noreferrer">Popular article list</a> · <a href="https://en.wikipedia.org" target="_blank" rel="noreferrer">Wikipedia</a></p></main>}
    {page === "profile" && phase !== "running" && <AccountPage rules={settings.rules} signedIn={auth.isSignedIn} name={auth.displayName} stats={stats} runs={runs} legacyRuns={legacyRuns} decimals={settings.timerDecimals} onClear={clearAllRuns} />}
    {!zen && phase !== "running" && page !== "profile" && <footer class="footer"><a href="https://en.wikipedia.org" target="_blank" rel="noreferrer">articles from Wikipedia</a><span>inspired by <a href="https://monkeytype.com" target="_blank" rel="noreferrer">MonkeyType</a></span><Link to={{ page: "settings" }}>{activeThemeName} theme</Link></footer>}
  </div>;
}

function runBar(settings: Settings, pair: { from: string; to: string }, steps: Step[], desc: { from: string; to: string }, elapsed: number, sections: { id: string; text: string; level: number }[], contentsOpen: boolean, setContentsOpen: (open: boolean) => void, quit: (outcome: Outcome) => void) {
  return <header class={`run-bar ${settings.hudPosition === "bottom" ? "run-bar-bottom" : ""}`}>
    <div class="run-info">{settings.target && <span class="run-target">to <strong>{pair.to}</strong></span>}{settings.target && settings.targetHint && desc.to && <span class="target-hint">{desc.to}</span>}</div>
    {settings.trail && <ol class="run-trail" aria-label="Route">{steps.map((step, index) => <li class={index === steps.length - 1 ? "trail-current" : ""}>{index > 0 && <span aria-hidden="true">→</span>}{step.title}</li>)}</ol>}
    {settings.clickCount && <span class="run-count">{steps.length - 1}<span> {steps.length === 2 ? "click" : "clicks"}</span></span>}
    {settings.timer && <span class="run-clock" role="timer">{formatTime(elapsed, settings.timerDecimals)}</span>}
    {settings.contents && sections.length > 0 && <button class="contents-toggle" aria-expanded={contentsOpen} onClick={() => setContentsOpen(!contentsOpen)}>contents</button>}
    <button class="run-quit" onClick={() => quit("quit")} aria-label="Quit run">quit</button>
  </header>;
}

function Section({ title, aside, children }: { title: string; aside?: ComponentChildren; children?: ComponentChildren }) {
  return <section class="section">
    <div class="section-head"><h2>{title}</h2>{aside && <div class="section-aside">{aside}</div>}</div>
    {children}
  </section>;
}

function PageHead({ crumbs, title, meta, actions }: { crumbs: [string, Route][]; title: ComponentChildren; meta?: ComponentChildren; actions?: ComponentChildren }) {
  return <header class="page-head">
    <nav class="crumbs" aria-label="Breadcrumb">{crumbs.map(([label, to], i) => <>{i > 0 && <span aria-hidden="true">/</span>}<Link to={to}>{label}</Link></>)}</nav>
    <h1>{title}</h1>
    {meta && <p class="page-meta">{meta}</p>}
    {actions && <div class="page-actions">{actions}</div>}
  </header>;
}

const pairTitle = (from: string, to: string) => <>{from} <span class="title-arrow" aria-hidden="true">→</span><span class="sr-only"> to </span> <em>{to}</em></>;

function LeaderboardBody({ board, decimals }: { board: string; decimals: number }) {
  const data = client.useQuery("leaderboard", board);
  if (!data) return <p class="leaderboard-empty">loading…</p>;
  return <>
    {data.entries.length === 0 ? <p class="leaderboard-empty">No finishers yet. Be the first on this board.</p> : <ol class="lb-table">{data.entries.map((entry, i) => <li class={entry.mine ? "lb-mine" : ""}><span class="lb-rank">{i + 1}</span><span class="lb-name">{entry.name}</span><span class="lb-time">{formatTime(entry.timeMs, decimals)}s</span><span class="lb-clicks">{plural(entry.clicks, "click")}</span></li>)}</ol>}
    {data.mine ? <p class="leaderboard-mine">you're #{data.mine.rank} of {data.mine.total}{data.mine.total > 1 ? ` · faster than ${data.mine.beatenPct}% of finishers` : ""} · {formatTime(data.mine.timeMs, decimals)}s</p> : data.total > 0 ? <p class="leaderboard-note">{plural(data.total, "finisher")} so far. Finish to join the board.</p> : null}
  </>;
}

function Leaderboard({ board, heading, decimals = 1, panel = false, aside }: { board: string; heading: string; decimals?: number; panel?: boolean; aside?: ComponentChildren }) {
  if (panel) return <Section title={heading} aside={aside}><div class="panel"><LeaderboardBody board={board} decimals={decimals} /></div></Section>;
  return <section class="leaderboard" aria-label={heading}><h3>{heading}</h3><LeaderboardBody board={board} decimals={decimals} /></section>;
}

function RunRow({ run, label, decimals, badge }: { run: Run; label: ComponentChildren; decimals: number; badge?: ComponentChildren }) {
  return <Link class="history-row" to={{ page: "run", id: run.id }}>
    <span>{label}</span>
    <span>{run.outcome === "finished" ? `${formatTime(run.timeMs, decimals)}s` : run.outcome}{badge}</span>
    <span>{plural(run.steps.length - 1, "click")}</span>
  </Link>;
}

function AccountPage({ rules, signedIn, name, stats, runs, legacyRuns, decimals, onClear }: { rules: Rules; signedIn: boolean; name?: string | null; stats: Stats; runs: Run[]; legacyRuns: Set<string>; decimals: number; onClear: () => void }) {
  const [shown, setShown] = useState(30);
  const time = (ms: number | null) => (ms === null ? "—" : `${formatTime(ms, decimals)}s`);
  return <main class="content-page dash">
    <PageHead crumbs={[["play", { page: "play" }], ["account", { page: "profile" }]]} title={signedIn ? (name || "your account") : "your account"}
      meta={signedIn ? "Your runs and settings sync across devices." : "Playing as a guest in this browser. Sign in to keep runs and settings across devices."}
      actions={signedIn ? <button class="button" onClick={() => void signOut()}>sign out</button> : <SignInWithGoogle class="button primary" />} />
    <Section title="overview" aside={<span>sprint {stats.sprint.total} runs · {stats.sprint.percent}% reached · zen {stats.zen.total} runs · {stats.zen.percent}% reached</span>}>
      <dl class="panel stat-grid stat-grid-4">
        <div class="stat-hero"><dt>best time</dt><dd>{time(stats.bestTime)}{stats.bestTimeId && legacyRuns.has(stats.bestTimeId) ? <small> legacy</small> : null}</dd></div>
        <div><dt>runs</dt><dd>{stats.total}</dd></div>
        <div><dt>reached target</dt><dd>{stats.wins}</dd></div>
        <div><dt>win rate</dt><dd>{stats.winRate}%</dd></div>
        <div><dt>recent median</dt><dd>{time(stats.recentMedian)}</dd></div>
        <div><dt>fewest clicks</dt><dd>{stats.bestClicks ?? "—"}</dd></div>
        <div><dt>daily streak</dt><dd>{stats.streak}</dd></div>
        <div><dt>best streak</dt><dd>{stats.best}</dd></div>
      </dl>
    </Section>
    <div class="dash-grid">
      <div class="dash-col">
        <Section title="recent runs" aside={runs.length ? <span>{plural(runs.length, "run")}</span> : undefined}>
          <div class="panel">
            {runs.length === 0 ? <p class="leaderboard-empty">No runs yet. <Link to={{ page: "play" }}>Play one</Link>.</p> : <>
              {runs.slice(0, shown).map((run) => <RunRow run={run} decimals={decimals} label={`${run.from} → ${run.to}${runRules(run) !== "classic" ? ` · ${rulesLabel(runRules(run))}` : ""}`} badge={run.outcome === "finished" && stats.bestByPair.get(`${runRules(run)}:${run.from}→${run.to}`) === run.timeMs ? <span class={`pb-badge${legacyRuns.has(run.id) ? " legacy" : ""}`} title={legacyRuns.has(run.id) ? "This route no longer exists on Wikipedia" : undefined}>{legacyRuns.has(run.id) ? "legacy" : "PB"}</span> : undefined} />)}
              {runs.length > shown && <button class="plain-button panel-more" onClick={() => setShown((n) => n + 30)}>show {Math.min(30, runs.length - shown)} more</button>}
            </>}
          </div>
        </Section>
        {runs.length > 0 && <button class="plain-button danger" onClick={() => { if (window.confirm("Delete every run? This cannot be undone.")) onClear(); }}>clear run history</button>}
      </div>
      <div class="dash-col">
        <Leaderboard panel board={dailyBoard(dayKey(), rules)} heading={`today's daily · ${rulesLabel(rules)}`} decimals={decimals} aside={<Link to={{ page: "leaderboards" }}>all leaderboards</Link>} />
      </div>
    </div>
  </main>;
}

function RunPage({ run, loaded, legacyBroken, decimals, ensureLegacy, onReplay }: { run: Run | null; loaded: boolean; legacyBroken: boolean; decimals: number; ensureLegacy: (run: Run) => void; onReplay: (run: Run) => void }) {
  if (!run) return <main class="content-page dash">
    <PageHead crumbs={[["account", { page: "profile" }], ["run", { page: "profile" }]]} title="run not found"
      meta={loaded ? "This run isn't in your history. Runs are only visible to the player who made them." : "Loading your runs…"} />
  </main>;
  const from = run.steps[0]?.title ?? run.from, to = run.outcome === "finished" ? run.steps[run.steps.length - 1]?.title ?? run.to : run.to;
  const finished = run.outcome === "finished";
  const clicks = run.steps.length - 1;
  const slowest = Math.max(0, ...run.steps.map((step, i) => (i ? step.at - run.steps[i - 1].at : 0)));
  return <main class="content-page dash">
    <PageHead crumbs={[["account", { page: "profile" }], ["run", { page: "run", id: run.id }]]} title={pairTitle(from, to)}
      meta={<>{new Date(run.startedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · {run.mode} · {rulesLabel(runRules(run))}{run.daily && <span class="chip">daily {run.daily}</span>}{legacyBroken && <span class="chip chip-warn">route no longer exists</span>}</>}
      actions={<><button class="button primary" onClick={() => onReplay(run)}>replay</button><Link class="plain-button" to={{ page: "pair", from, to }}>pair page</Link>{run.daily && <Link class="plain-button" to={{ page: "leaderboards", date: run.daily }}>daily leaderboard</Link>}</>} />
    <dl class="panel stat-grid stat-strip">
      <div class="stat-hero"><dt>{finished ? "time" : "result"}</dt><dd>{finished ? `${formatTime(run.timeMs, decimals)}s` : run.outcome}</dd></div>
      <div><dt>clicks</dt><dd>{clicks}</dd></div>
      <div><dt>avg per click</dt><dd>{clicks ? `${formatTime(run.timeMs / clicks, decimals)}s` : "—"}</dd></div>
      <div><dt>slowest click</dt><dd>{clicks ? `${formatTime(slowest, decimals)}s` : "—"}</dd></div>
    </dl>
    <div class="dash-grid">
      <div class="dash-col">
        <Section title="route">
          <ol class="panel step-list">{run.steps.map((step, i) => <li class={`${i === 0 ? "step-start" : ""}${finished && i === run.steps.length - 1 ? " step-end" : ""}`}>
            <span class="step-n">{i === 0 ? "start" : i}</span>
            <span class="step-title">{step.title}</span>
            <span class="step-split">{i === 0 ? "" : `+${formatTime(step.at - run.steps[i - 1].at, decimals)}s`}</span>
            <span class="step-at">{i === 0 ? "" : `${formatTime(step.at, decimals)}s`}</span>
          </li>)}</ol>
        </Section>
      </div>
      <div class="dash-col">
        {finished ? <Leaderboard panel board={boardForRun(run)} heading={run.daily ? "daily leaderboard" : "pair leaderboard"} decimals={decimals} /> : <Section title="leaderboard"><div class="panel"><p class="leaderboard-empty">Only finished runs go on the leaderboard.</p></div></Section>}
      </div>
    </div>
    {finished && <Section title="vs. the shortest route"><div class="panel"><RouteGraph key={run.id} result={run} legacyBroken={legacyBroken} ensureLegacy={ensureLegacy} /></div></Section>}
  </main>;
}

function LeaderboardsPage({ initialRules, date, runs, decimals }: { initialRules: Rules; date?: string; runs: Run[]; decimals: number }) {
  const [rules, setRules] = useState<Rules>(initialRules);
  const today = dayKey();
  const day = date ?? today;
  const [daily, setDaily] = useState<{ status: "loading" | "failed" | "done"; pair: DailyPair | null }>({ status: "loading", pair: null });
  useEffect(() => {
    if (day > today) return;
    let active = true;
    setDaily({ status: "loading", pair: null });
    dailyPairFor(day).then((pair) => { if (active) setDaily({ status: "done", pair }); }).catch(() => { if (active) setDaily({ status: "failed", pair: null }); });
    return () => { active = false; };
  }, [day]);
  const shift = (days: number) => { const next = new Date(`${day}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + days); return dayKey(next); };
  const label = day === today ? "today" : shift(1) === today ? "yesterday" : new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });
  const played = useMemo(() => {
    const pairs = new Map<string, { from: string; to: string; best: number; count: number }>();
    for (const run of runs) {
      if (run.outcome !== "finished" || runRules(run) !== rules) continue;
      const from = run.steps[0]?.title ?? run.from, to = run.steps[run.steps.length - 1]?.title ?? run.to, key = `${from}|${to}`;
      const entry = pairs.get(key);
      if (entry) { entry.best = Math.min(entry.best, run.timeMs); entry.count++; }
      else pairs.set(key, { from, to, best: run.timeMs, count: 1 });
    }
    return [...pairs.values()].slice(0, 15);
  }, [runs, rules]);
  const dayNav = <nav class="day-nav" aria-label="Choose a day">
    <Link class="day-step" to={{ page: "leaderboards", date: shift(-1) }} aria-label="previous day" title="previous day">←</Link>
    <span class="day-label">{label}{day !== today && <small>{day}</small>}</span>
    {day < today ? <Link class="day-step" to={shift(1) === today ? { page: "leaderboards" } : { page: "leaderboards", date: shift(1) }} aria-label="next day" title="next day">→</Link> : <span class="day-step day-step-off" aria-hidden="true">→</span>}
  </nav>;
  return <main class="content-page dash">
    <PageHead crumbs={[["play", { page: "play" }], ["leaderboards", { page: "leaderboards" }]]} title="leaderboards" meta="One daily pair for everyone, plus a board for every pair anyone has finished. Each mode has its own boards."
      actions={<ModeSwitch value={rules} onChange={setRules} label="Leaderboard mode" />} />
    <div class="dash-grid">
      <div class="dash-col">
        <Section title={`daily · ${rulesLabel(rules)}`} aside={dayNav}>
          <div class="panel">
            {day > today ? <p class="leaderboard-empty">That day hasn't happened yet.</p> : <>
              <div class="daily-pair-card">
                {daily.status === "done" && daily.pair ? <>
                  <Link class="daily-pair-title" to={{ page: "pair", from: daily.pair.from, to: daily.pair.to }}>{pairTitle(daily.pair.from, daily.pair.to)}</Link>
                  <span class="daily-pair-sub">{day === today ? "today's daily pair" : `daily pair for ${label}`}</span>
                </> : <span class="daily-pair-sub">{daily.status === "failed" ? "The daily pair for this day couldn't be loaded." : "loading the daily pair…"}</span>}
              </div>
              <LeaderboardBody board={dailyBoard(day, rules)} decimals={decimals} />
            </>}
          </div>
        </Section>
      </div>
      <div class="dash-col">
        <Section title={`your pairs · ${rulesLabel(rules)}`} aside={played.length ? <span>best · finishes</span> : undefined}>
          <div class="panel">
            {played.length === 0 ? <p class="leaderboard-empty">Finish a run in {rulesLabel(rules)} mode and its pair shows up here, with a link to its leaderboard.</p> : played.map((entry) => <Link class="history-row" to={{ page: "pair", from: entry.from, to: entry.to }}><span>{entry.from} → {entry.to}</span><span>{formatTime(entry.best, decimals)}s</span><span>{entry.count}×</span></Link>)}
          </div>
        </Section>
      </div>
    </div>
  </main>;
}

async function shortestPaths(source: string, target: string) {
  const response = await fetch("https://api.sixdegreesofwikipedia.com/paths", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, target }) });
  if (!response.ok) throw new Error("lookup failed");
  const data = await response.json() as { paths: number[][]; pages: Record<string, { title: string }> };
  return data.paths.map((path) => path.map((id) => data.pages[id]?.title ?? ""));
}

const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`;

function PairPage({ from, to, runs, decimals, dailyPair, legacyRuns, rules, onRules, onStart, onRace, onCopy }: { from: string; to: string; runs: Run[]; decimals: number; dailyPair: DailyPair | null; legacyRuns: Set<string>; rules: Rules; onRules: (rules: Rules) => void; onStart: (from: string, to: string) => void; onRace: (from: string, to: string) => void; onCopy: (from: string, to: string) => void }) {
  const [ends, setEnds] = useState<{ from: Article; to: Article } | null>(null);
  const [error, setError] = useState("");
  const [desc, setDesc] = useState({ from: "", to: "" });
  const [route, setRoute] = useState<{ status: "idle" | "loading" | "failed" | "done"; paths: string[][] }>({ status: "idle", paths: [] });
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [first, last] = await Promise.all([loadArticle(from), loadArticle(to)]);
        if (!active) return;
        if (first.title === last.title) throw new Error("Choose two different articles.");
        setEnds({ from: first, to: last });
        const [a, b] = await Promise.all([description(first.title), description(last.title)]);
        if (active) setDesc({ from: a, to: b });
      } catch (err) { if (active) setError(err instanceof Error ? err.message : "Couldn't open that pair."); }
    })();
    return () => { active = false; };
  }, [from, to]);

  const F = ends?.from.title ?? from, T = ends?.to.title ?? to;
  const mine = runs.filter((run) => runRules(run) === rules && (run.steps[0]?.title ?? run.from) === F && (run.outcome === "finished" ? run.steps[run.steps.length - 1]?.title === T : run.to === T || cleanTitle(run.to) === cleanTitle(T)));
  const finished = mine.filter((run) => run.outcome === "finished");
  const times = finished.map((run) => run.timeMs).sort((a, b) => a - b);
  const best = finished.length ? finished.reduce((a, b) => (b.timeMs < a.timeMs ? b : a)) : null;
  const isDaily = !!dailyPair && dailyPair.date === dayKey() && dailyPair.from === F && dailyPair.to === T;
  const wiki = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
  const loadingValue = <span class="fact-loading">…</span>;

  async function findRoute() {
    setRoute({ status: "loading", paths: [] });
    try { setRoute({ status: "done", paths: await shortestPaths(F, T) }); }
    catch { setRoute({ status: "failed", paths: [] }); }
  }

  return <main class="content-page dash">
    <PageHead crumbs={[["play", { page: "play" }], ["pair", { page: "pair", from: F, to: T }]]} title={pairTitle(F, T)}
      meta={isDaily ? <span class="chip">today's daily pair</span> : undefined}
      actions={error ? undefined : <><button class="button primary" disabled={!ends} onClick={() => onStart(F, T)}>start <span aria-hidden>→</span></button><button class="plain-button" onClick={() => onCopy(F, T)}>copy link</button><button class="plain-button" disabled={!ends} onClick={() => onRace(F, T)}>race a friend</button><ModeSwitch value={rules} onChange={onRules} /></>} />
    {error ? <div class="panel"><p class="pair-error">{error}</p></div> : <div class="dash-grid">
      <div class="dash-col">
        {isDaily && dailyPair && <Leaderboard panel board={dailyBoard(dailyPair.date, rules)} heading={`today's daily · ${rulesLabel(rules)}`} decimals={decimals} />}
        <Leaderboard panel board={pairBoard(F, T, rules)} heading={`pair leaderboard · ${rulesLabel(rules)}`} decimals={decimals} />
        <Section title={`your runs · ${rulesLabel(rules)}`} aside={mine.length ? <span>{plural(mine.length, "attempt")}</span> : undefined}>
          <div class="panel">
            {mine.length === 0 ? <p class="leaderboard-empty">You haven't played this pair in {rulesLabel(rules)} mode yet.</p> : <>
              <dl class="stat-grid stat-grid-tight">
                <div class="stat-hero"><dt>best</dt><dd>{best ? `${formatTime(best.timeMs, decimals)}s` : "—"}{best && legacyRuns.has(best.id) ? <small> legacy</small> : null}</dd></div>
                <div><dt>median</dt><dd>{times.length ? `${formatTime(times[Math.floor(times.length / 2)], decimals)}s` : "—"}</dd></div>
                <div><dt>fewest clicks</dt><dd>{finished.length ? Math.min(...finished.map((run) => run.steps.length - 1)) : "—"}</dd></div>
                <div><dt>reached</dt><dd>{finished.length}/{mine.length}</dd></div>
              </dl>
              <div class="panel-rows">{mine.map((run) => <RunRow run={run} decimals={decimals} label={`${new Date(run.startedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · ${run.mode}`} badge={best?.id === run.id && mine.length > 1 ? <span class={`pb-badge${legacyRuns.has(run.id) ? " legacy" : ""}`}>{legacyRuns.has(run.id) ? "legacy" : "PB"}</span> : undefined} />)}</div>
            </>}
          </div>
        </Section>
      </div>
      <div class="dash-col">
        <Section title="the articles">
          <div class="panel article-ends">
            <div><span class="end-label">start</span><a href={wiki(F)} target="_blank" rel="noreferrer">{F}</a><p>{desc.from || " "}</p></div>
            <div><span class="end-label">target</span><a class="end-target" href={wiki(T)} target="_blank" rel="noreferrer">{T}</a><p>{desc.to || " "}</p></div>
          </div>
        </Section>
        <Section title="pair facts">
          <dl class="panel fact-list">
            <div><dt>links on the start page</dt><dd>{ends ? ends.from.links.length.toLocaleString() : loadingValue}</dd></div>
            <div><dt>links on the target page</dt><dd>{ends ? ends.to.links.length.toLocaleString() : loadingValue}</dd></div>
            <div><dt>start links straight to target</dt><dd>{ends ? (ends.from.links.includes(T) ? "yes" : "no") : loadingValue}</dd></div>
            <div><dt>target links back</dt><dd>{ends ? (ends.to.links.includes(F) ? "yes" : "no") : loadingValue}</dd></div>
          </dl>
        </Section>
        <Section title="shortest route">
          <div class="panel">
            {route.status === "done" && route.paths[0] ? <>
              <p class="route-count"><strong>{plural(route.paths[0].length - 1, "click")}</strong><span>{plural(route.paths.length, "route")} this short</span></p>
              <ol class="step-list step-list-compact">{route.paths[0].map((title, i) => <li class={i === route.paths[0].length - 1 ? "step-end" : i === 0 ? "step-start" : ""}><span class="step-n">{i === 0 ? "start" : i}</span><span class="step-title">{title}</span></li>)}</ol>
              <a class="panel-link" href={`https://www.sixdegreesofwikipedia.com/?source=${encodeURIComponent(F)}&target=${encodeURIComponent(T)}`} target="_blank" rel="noreferrer">see every route on Six Degrees of Wikipedia</a>
            </> : route.status === "done" ? <p class="leaderboard-empty">No route found.</p> : <>
              <p class="leaderboard-empty">{route.status === "failed" ? "Six Degrees of Wikipedia didn't answer." : "Look up the fewest clicks this pair can be done in. Spoilers."}</p>
              <button class="settings-action" disabled={route.status === "loading" || !ends} onClick={() => void findRoute()}>{route.status === "loading" ? "finding…" : route.status === "failed" ? "try again" : "find the shortest route"}</button>
            </>}
          </div>
        </Section>
      </div>
    </div>}
  </main>;
}

type RouteEdge = { from: string; to: string; kind: "yours" | "shortcut" | "optimal"; saves?: number; fromIndex?: number; toIndex?: number };

function RouteGraph({ result, legacyBroken, ensureLegacy }: { result: Run; legacyBroken: boolean; ensureLegacy: (run: Run) => void }) {
  const [status, setStatus] = useState<"idle" | "loading" | "failed" | "done">("idle");
  const [optimal, setOptimal] = useState<string[] | null>(null);
  const [optimalTotal, setOptimalTotal] = useState(0);
  const [shortcuts, setShortcuts] = useState<RouteEdge[]>([]);
  const [selected, setSelected] = useState<RouteEdge | null>(null);
  const [inspectorState, setInspectorState] = useState<"idle" | "loading" | "done" | "failed">("idle");
  const [linkMissing, setLinkMissing] = useState(false);
  const inspectorBodyRef = useRef<HTMLDivElement>(null);
  const inspectorScrollRef = useRef<HTMLDivElement>(null);
  const yourTitles = result.steps.map((step) => step.title);
  const yourClicks = yourTitles.length - 1;

  async function lookup() {
    setStatus("loading");
    try {
      const paths = await shortestPaths(yourTitles[0], yourTitles[yourTitles.length - 1]);
      setOptimal(paths[0] ?? null);
      setOptimalTotal(paths.length);
      setStatus("done");
      try {
        const found: RouteEdge[] = [];
        for (let i = 0; i < yourTitles.length - 1; i++) {
          const article = cachedArticle(yourTitles[i]) ?? await loadArticle(yourTitles[i]);
          for (let j = i + 2; j < yourTitles.length; j++) {
            if (article.links.includes(yourTitles[j])) found.push({ from: yourTitles[i], to: yourTitles[j], kind: "shortcut", saves: j - i - 1, fromIndex: i, toIndex: j });
          }
        }
        setShortcuts(found);
      } catch { /* shortcuts are best-effort on top of the optimal path */ }
    } catch { setStatus("failed"); }
  }

  useEffect(() => { ensureLegacy(result); }, [result.id]);
  useEffect(() => {
    if (!selected) { setInspectorState("idle"); return; }
    let active = true;
    setInspectorState("loading");
    setLinkMissing(false);
    void (async () => {
      try {
        const article = cachedArticle(selected.from) ?? await loadArticle(selected.from);
        if (!active || !inspectorBodyRef.current) return;
        inspectorBodyRef.current.innerHTML = article.html;
        const link = inspectorBodyRef.current.querySelector<HTMLElement>(`a[data-article="${CSS.escape(selected.to)}"]`);
        if (link) {
          link.dataset.target = "true";
          const scroller = inspectorScrollRef.current;
          if (scroller) scroller.scrollTo({ top: Math.max(0, link.offsetTop - scroller.clientHeight / 2), behavior: "smooth" });
        } else setLinkMissing(true);
        setInspectorState("done");
      } catch { if (active) setInspectorState("failed"); }
    })();
    return () => { active = false; };
  }, [selected]);

  if (status === "idle" || status === "loading" || status === "failed") return <div class="route-lookup"><button class="plain-button" disabled={status === "loading"} onClick={() => void lookup()}>{status === "loading" ? "finding shortest routes…" : status === "failed" ? "try again" : "compare with the shortest route"}</button>{status === "failed" && <span>Six Degrees of Wikipedia didn’t answer.</span>}</div>;

  const cols = Math.max(yourTitles.length, optimal?.length ?? 0, 1);
  const xFor = (index: number) => ((index + 0.5) / cols) * 1000;
  const yYour = 78, yOpt = 172;
  const optClicks = optimal ? optimal.length - 1 : 0;
  const diff = yourClicks - optClicks;
  const shared = new Set(yourTitles.filter((title) => optimal?.includes(title)));
  const optimalTitles = optimal ?? [];
  const renderEdge = (edge: RouteEdge, path: string, key: string) => {
    const isSelected = selected?.from === edge.from && selected?.to === edge.to && selected?.kind === edge.kind;
    return <g key={key} class="route-edge" onClick={() => setSelected(edge)}>
      <title>{edge.from} → {edge.to}</title>
      <path d={path} fill="none" vectorEffect="non-scaling-stroke" class={`route-edge-visible${isSelected ? " selected" : ""}`} style={{ stroke: edge.kind === "yours" ? "var(--text)" : "var(--main)", strokeWidth: isSelected ? 4 : 2.5, strokeDasharray: edge.kind === "shortcut" ? "7 6" : undefined, opacity: edge.kind === "yours" ? .8 : 1 }} />
      <path d={path} fill="none" vectorEffect="non-scaling-stroke" class="route-edge-hit" style={{ stroke: "transparent", strokeWidth: 16 }} />
    </g>;
  };
  return <section class="route-graph-wrap" aria-label="Your route compared with the shortest route">
    <p class="route-summary">optimal was <strong>{optClicks} {optClicks === 1 ? "click" : "clicks"}</strong> · you took {yourClicks} {yourClicks === 1 ? "click" : "clicks"}{diff > 0 ? ` · ${diff} extra` : diff < 0 ? " · you beat the known best" : " · you matched the optimal route"}{shortcuts.length ? ` · ${shortcuts.length} ${shortcuts.length === 1 ? "shortcut" : "shortcuts"} missed` : ""}{legacyBroken ? " · this route no longer exists" : ""}</p>
    <div class={`route-scroll${selected ? " has-selection" : ""}`}>
      <div class="route-canvas" style={{ width: `${Math.max(100, cols * 15)}%` }}>
        <svg viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden="true">
          {yourTitles.slice(0, -1).map((from, i) => renderEdge({ from, to: yourTitles[i + 1], kind: "yours" }, `M ${xFor(i)} ${yYour} L ${xFor(i + 1)} ${yYour}`, `yours-${i}`))}
          {optimalTitles.slice(0, -1).map((from, i) => renderEdge({ from, to: optimalTitles[i + 1], kind: "optimal" }, `M ${xFor(i)} ${yOpt} L ${xFor(i + 1)} ${yOpt}`, `optimal-${i}`))}
          {shortcuts.map((edge) => renderEdge(edge, `M ${xFor(edge.fromIndex ?? 0)} ${yYour} Q ${(xFor(edge.fromIndex ?? 0) + xFor(edge.toIndex ?? 0)) / 2} ${yYour - 56} ${xFor(edge.toIndex ?? 0)} ${yYour}`, `shortcut-${edge.fromIndex}-${edge.toIndex}`))}
        </svg>
        <span class="route-lane-label" style={{ top: "8px" }}>your route</span>
        <span class="route-lane-label" style={{ top: `${yOpt - 34}px` }}>optimal route</span>
        {yourTitles.map((title, i) => <span key={`yn-${i}`} class={`route-node${shared.has(title) ? " shared" : ""}`} style={{ left: `${((i + 0.5) / cols) * 100}%`, top: `${yYour}px` }} title={title}>{title}</span>)}
        {(optimal ?? []).map((title, i) => <span key={`on-${i}`} class={`route-node${shared.has(title) ? " shared" : ""}`} style={{ left: `${((i + 0.5) / cols) * 100}%`, top: `${yOpt}px` }} title={title}>{title}</span>)}
      </div>
    </div>
    <div class="route-legend"><span><i class="sw-yours" />your route</span><span><i class="sw-optimal" />optimal route</span>{shortcuts.length > 0 && <span><i class="sw-shortcut" />shortcut you missed</span>}<span>click any line to see its link</span></div>
    {selected ? <div class="route-inspector">
      <div class="route-inspector-head"><span>{selected.from} → {selected.to}{selected.kind === "shortcut" ? ` · shortcut${selected.saves ? `, saves ${selected.saves}` : ""}` : selected.kind === "optimal" ? " · optimal route" : " · your step"}{linkMissing ? " · link no longer on this page" : ""}</span><button class="plain-button" onClick={() => setSelected(null)}>close</button></div>
      <div class="route-inspector-body" ref={inspectorScrollRef} onClickCapture={(event) => event.preventDefault()}>
        {inspectorState === "loading" && <p class="route-inspector-loading">opening {selected.from}…</p>}
        {inspectorState === "failed" && <p class="route-inspector-loading">Couldn’t open {selected.from}.</p>}
        <div class="wiki-page route-inspector-page"><div class="wiki-body" ref={inspectorBodyRef} /></div>
      </div>
    </div> : null}
    <p class="route-foot">{optimalTotal.toLocaleString()} {optimalTotal === 1 ? "shortest route" : "shortest routes"} known · <a href={`https://www.sixdegreesofwikipedia.com/?source=${encodeURIComponent(yourTitles[0])}&target=${encodeURIComponent(yourTitles[yourTitles.length - 1])}`} target="_blank" rel="noreferrer">see them all on Six Degrees of Wikipedia</a></p>
  </section>;
}

