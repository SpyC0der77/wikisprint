import { SignInWithGoogle, createClient, signOut, useAuth } from "lakebed/client";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type app from "../server/index";
import popular from "../lib/popular.json";
import { THEMES } from "../shared/themes";
import { styles } from "./style";
import { ARTICLE_FONTS, DEFAULTS, UI_FONTS, cleanSettings, type Settings } from "./settings-data";
import { SettingsView } from "./settings-view";
import { cachedArticle, cleanTitle, loadArticle, prefetchArticle, type Article } from "./wiki";

const client = createClient<typeof app>();
type Page = "play" | "settings" | "about" | "profile";
type Mode = "sprint" | "zen";
type Outcome = "finished" | "quit" | "time" | "clicks";
type Step = { title: string; at: number };
type Run = { id: string; from: string; to: string; mode: Mode; startedAt: number; timeMs: number; outcome: Outcome; steps: Step[]; daily?: string; legacy?: boolean; legacyAt?: number };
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
const formatTime = (ms: number, decimals = 1) => (ms / 1000).toFixed(decimals);
const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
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
function seededRandom(seedText: string) {
  let state = 2166136261;
  for (let i = 0; i < seedText.length; i++) { state ^= seedText.charCodeAt(i); state = Math.imul(state, 16777619); }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type DailyPair = { date: string; from: string; to: string };
let dailyCache: { date: string; promise: Promise<DailyPair> } | null = null;
function dailyPairFor(date: string): Promise<DailyPair> {
  if (dailyCache?.date !== date) {
    dailyCache = { date, promise: prepareDailyPair(date) };
    dailyCache.promise.catch(() => { if (dailyCache?.date === date) dailyCache = null; });
  }
  return dailyCache.promise;
}
async function prepareDailyPair(date: string): Promise<DailyPair> {
  const pool = popular as string[];
  const random = seededRandom(`wikisprint-daily:${date}`);
  for (let attempt = 0; attempt < 6; attempt++) {
    const from = pool[Math.floor(random() * pool.length)];
    let to = pool[Math.floor(random() * pool.length)];
    while (to === from) to = pool[Math.floor(random() * pool.length)];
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
  const saveRun = client.useMutation("saveRun");
  const saveSettings = client.useMutation("saveSettings");
  const clearCloudRuns = client.useMutation("clearRuns");
  const setRunLegacy = client.useMutation("setRunLegacy");
  const [page, setPage] = useState<Page>("play");
  const [settings, setSettings] = useState<Settings>(saved.current.settings);
  const [runs, setRuns] = useState<Run[]>(saved.current.runs);
  const [modeOverride, setModeOverride] = useState<Mode | null>(null);
  const mode = modeOverride ?? settings.defaultMode;
  const [pair, setPair] = useState(pairFromUrl);
  const [dailyPair, setDailyPair] = useState<DailyPair | null>(null);
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [article, setArticle] = useState<Article | null>(null);
  const [desc, setDesc] = useState({ from: "", to: "" });
  const checkingLegacy = useRef<Set<string>>(new Set());
  const pushedLegacy = useRef<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeLeaving, setNoticeLeaving] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [steps, setSteps] = useState<Step[]>([]);
  const [result, setResult] = useState<Run | null>(null);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [now, setNow] = useState(Date.now());
  const [runTheme, setRunTheme] = useState<string | null>(null);
  const [systemDark, setSystemDark] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches);
  const [activeContents, setActiveContents] = useState(false);
  const [sections, setSections] = useState<{ id: string; text: string; level: number }[]>([]);
  const activePairSettingsKey = useRef(pairSettingsKey(settings));
  activePairSettingsKey.current = pairSettingsKey(settings);
  const articleHost = useRef<HTMLDivElement>(null);
  const preparedPair = useRef<{ key: string; value: PreparedPair } | null>(null);
  const preparingPair = useRef<{ key: string; promise: Promise<PreparedPair> } | null>(null);
  const identityLoaded = useRef(false);
  const saveTimer = useRef<number>();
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
  useEffect(() => {
    if (!notice) return;
    setNoticeLeaving(false);
    const leave = window.setTimeout(() => setNoticeLeaving(true), 4200);
    const clear = window.setTimeout(() => setNotice(""), 4500);
    return () => { window.clearTimeout(leave); window.clearTimeout(clear); };
  }, [notice]);
  // Whenever runs change (load, cloud merge, a finished run), recheck PB candidates whose verdict is stale.
  useEffect(() => { void ensureLegacyChecked(pbCandidates(runs)); }, [runs]);
  useEffect(() => {
    if (!cloud || identityLoaded.current) return;
    identityLoaded.current = true;
    const serverRuns = cloud.runs.map((payload) => { try { return JSON.parse(payload) as Run; } catch { return null; } }).filter((run): run is Run => !!run);
    const merged = [...new Map([...serverRuns, ...saved.current.runs].map((run) => [run.id, run])).values()].sort((a, b) => b.startedAt - a.startedAt).slice(0, 500);
    setRuns(merged);
    if (JSON.stringify(merged) !== JSON.stringify(serverRuns)) for (const run of merged) void saveRun(run.id, run.startedAt, JSON.stringify(run)).catch(() => {});
    if (cloud.settings) {
      try { const synced = cleanSettings(JSON.parse(cloud.settings)); setSettings(synced); }
      catch { /* use local defaults */ }
    } else if (saved.current.settings !== DEFAULTS) void saveSettings(JSON.stringify(saved.current.settings)).catch(() => {});
  }, [cloud]);
  useEffect(() => { if (phase !== "running") return; const timer = window.setInterval(() => setNow(Date.now()), 80); const limit = settings.timeLimit ? window.setTimeout(() => end("time", settings.timeLimit * 1000), settings.timeLimit * 1000) : undefined; return () => { clearInterval(timer); if (limit) clearTimeout(limit); }; }, [phase, settings.timeLimit]);
  useEffect(() => {
    const timer = window.setTimeout(async () => {
      if (query.trim().length < 2) { setSuggestions([]); return; }
      try {
        const data = await fetch(`https://en.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(query)}&limit=6`).then((r) => r.json());
        setSuggestions((data.pages ?? []).map((item: { title: string }) => item.title));
      } catch { setSuggestions([]); }
    }, 120);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    if (!article || !articleHost.current) return;
    articleHost.current.innerHTML = article.html;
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
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.matches("input, textarea, select");
      if (event.key.toLowerCase() === "z" && !typing && phase !== "running") { setModeOverride((current) => (current ?? settings.defaultMode) === "zen" ? "sprint" : "zen"); return; }
      if (settings.newPairKey !== "off" && event.key.toLowerCase() === settings.newPairKey && !typing) {
        event.preventDefault();
        const action = event.shiftKey ? "replay" : "new";
        if (phase === "running" && settings.confirmQuit && Date.now() - quitKeyAt.current > 1200) { quitKeyAt.current = Date.now(); pendingKeyAction.current = action; setNotice(`press ${event.shiftKey ? "shift + " : ""}${settings.newPairKey} again to ${action === "replay" ? "replay" : "quit"}`); return; }
        if (phase === "running") { const replay = event.shiftKey || pendingKeyAction.current === "replay"; pendingKeyAction.current = "new"; end("quit", undefined, undefined, false); if (replay) window.setTimeout(() => void start(), 0); else if (mode === "zen") window.setTimeout(() => void deal(), 30); }
        else if (phase === "done" && event.shiftKey) void start();
        else void deal();
        return;
      }
      if (event.key === "f" && (event.ctrlKey || event.metaKey) && phase === "running" && !settings.find) { event.preventDefault(); return; }
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Enter" && phase === "idle") { event.preventDefault(); void start(); }
      if (event.key === "Enter" && phase === "done") { event.preventDefault(); void deal(); }
      if (event.key === "Escape" && phase === "done") { event.preventDefault(); void deal(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, pair, article, steps, mode, settings]);

  useEffect(() => {
    const onPop = () => { if (phase === "running") { history.pushState(null, "", location.href); if (settings.back && steps.length > 1) void move(steps[steps.length - 2].title); } };
    if (phase === "running") history.pushState(null, "", location.href);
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
      const [first, last] = await Promise.all([loadArticle(from), loadArticle(to)]);
      if (forSettings.avoidDirect && first.links.includes(last.title)) continue;
      if (forSettings.descriptions) void Promise.all([description(first.title), description(last.title)]).catch(() => {});
      return { from: first.title, to: last.title };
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
    const key = pairSettingsKey(settings);
    setNotice(""); setResult(null); setPhase("idle"); setArticle(null);
    const ready = preparedPair.current?.key === key ? Promise.resolve(preparedPair.current.value) : warmNextPair(settings);
    if (!preparedPair.current?.key || preparedPair.current.key !== key) setLoading(true);
    try {
      const next = await ready;
      if (activePairSettingsKey.current !== key) { setLoading(false); return; }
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
    setNotice(""); setResult(null); setPhase("idle"); setArticle(null);
    try {
      const daily = dailyPair?.date === dayKey() ? dailyPair : await dailyPairFor(dayKey());
      setDailyPair(daily);
      setPair({ from: daily.from, to: daily.to });
    } catch { setNotice("Today's daily pair couldn't be prepared. Try again in a bit."); }
  }
  function challengeUrl(from = pair.from, to = pair.to) {
    const url = new URL(location.href);
    url.search = "";
    url.searchParams.set("from", from);
    url.searchParams.set("to", to);
    return url.href;
  }
  async function copyText(text: string, message: string) {
    try { await navigator.clipboard.writeText(text); setNotice(message); }
    catch { setNotice(text); }
  }
  async function ensureLegacyChecked(candidates: Run[]) {
    for (const run of candidates) {
      if (checkingLegacy.current.has(run.id)) continue;
      const fresh = typeof run.legacyAt === "number" && Date.now() - run.legacyAt < LEGACY_TTL;
      if (fresh) {
        if (!pushedLegacy.current.has(run.id)) { pushedLegacy.current.add(run.id); void setRunLegacy(run.id, !!run.legacy, run.legacyAt as number).catch(() => {}); }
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
      void setRunLegacy(run.id, broken, at).catch(() => {});
    }
  }
  const legacyRuns = useMemo(() => new Set(runs.filter((run) => run.legacy).map((run) => run.id)), [runs]);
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
      const time = Date.now(); setStartedAt(time); setSteps([{ title: first.title, at: 0 }]); setArticle(first); setPhase("running"); setPage("play");
      document.documentElement.classList.add("in-run");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Couldn't open that article."); }
    setLoading(false);
  }
  async function move(title: string) {
    if (phase !== "running" || loading || !title) return;
    if (settings.banned.some((name) => cleanTitle(name) === cleanTitle(title))) { setNotice(`${title} is on your banned list.`); return; }
    setLoading(true);
    try {
      const next = await loadArticle(title);
      if (settings.clickSound !== "off") playTone(settings.clickSound, settings.volume);
      const nextSteps = [...steps, { title: next.title, at: Date.now() - startedAt }]; setSteps(nextSteps); setArticle(next);
      if (next.title === pair.to) end("finished", Date.now() - startedAt, nextSteps);
      else if (settings.clickLimit && nextSteps.length - 1 >= settings.clickLimit) end("clicks", Date.now() - startedAt, nextSteps);
      else for (const ahead of next.links.slice(0, settings.prefetchLinks)) prefetchArticle(ahead);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Couldn't open that article."); }
    setLoading(false);
  }
  function end(outcome: Outcome, timeMs = Date.now() - startedAt, finalSteps = steps, autoNext = true) {
    if (phase !== "running") return;
    const run: Run = { id: crypto.randomUUID(), from: pair.from, to: pair.to, mode, startedAt, timeMs: Math.round(timeMs), outcome, steps: finalSteps, ...(dailyPair?.date === dayKey() && pair.from === dailyPair.from && pair.to === dailyPair.to ? { daily: dailyPair.date } : {}) };
    const nextRuns = [run, ...runs].slice(0, 500); setRuns(nextRuns); setResult(run); setPhase("done"); setArticle(null); setNotice(""); document.documentElement.classList.remove("in-run");
    void saveRun(run.id, run.startedAt, JSON.stringify(run)).catch((error) => setNotice(error instanceof Error ? error.message : "Run saved here, but cloud sync failed."));
    if (outcome === "finished" && settings.finishSound) playTone("finish", settings.volume);
    if (mode === "zen" && autoNext) { window.setTimeout(() => void deal(), 30); }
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
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => void saveSettings(JSON.stringify(next)).catch((error) => setNotice(error instanceof Error ? error.message : "Settings sync failed.")), 650);
      return next;
    });
    if (["pool", "list", "listFor", "avoidDirect", "banned", "descriptions"].includes(key)) preparedPair.current = null;
    if (["pool", "list", "listFor", "avoidDirect", "banned"].includes(key)) setPair({ from: "", to: "" });
  }
  const currentTime = phase === "running" ? Math.max(0, now - startedAt) : 0;
  const stats = useMemo(() => {
    const finished = runs.filter((run) => run.outcome === "finished");
    const recentTimes = finished.slice(0, 10).map((run) => run.timeMs).sort((a, b) => a - b);
    const bestByPair = new Map<string, number>();
    const pairCounts = new Map<string, number>();
    for (const run of finished) {
      const key = `${run.from}→${run.to}`;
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
  }, [runs]);
  if (auth.isLoading) return <main class="loading-state">wikisprint</main>;
  const zen = page === "play" && mode === "zen" && phase !== "running";
  return <div class={`app-shell ${zen || phase === "running" ? "bare-shell" : ""}`}>
    <style>{styles}</style>
    {!zen && phase !== "running" && <header class="topbar">
      <button class="brand" onClick={() => setPage("play")} aria-label="wikisprint home">{logo}<span>wikisprint</span></button>
      <nav aria-label="Main navigation">
        <button class="nav-button" aria-current={page === "play" ? "page" : undefined} onClick={() => setPage("play")}>play</button>
        <button class="nav-button" aria-current={page === "settings" ? "page" : undefined} onClick={() => setPage("settings")}>settings</button>
        <button class="nav-button" aria-current={page === "about" ? "page" : undefined} onClick={() => setPage("about")}>about</button>
      <button class="nav-button zen-toggle" aria-pressed={mode === "zen"} onClick={() => setModeOverride(mode === "zen" ? "sprint" : "zen")}>zen mode</button>
      </nav>
      <button class="nav-button account-link" onClick={() => setPage("profile")}>{auth.isSignedIn ? (auth.displayName || "profile") : "account"}</button>
    </header>}
    {notice && <div key="notice" class={`toast${noticeLeaving ? " toast-leaving" : ""}`} role="status" aria-live="polite"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5h.01"/></svg><span>{notice}</span></div>}
    {phase === "running" && page === "play" && article ? <div class="run-screen">
      {settings.hudPosition === "top" && runBar(settings, pair, steps, desc, currentTime, sections, activeContents, setActiveContents, end)}
      <div class="article-stage">
        {settings.contents && <aside class={`contents-sidebar ${activeContents ? "contents-open" : ""}`}><button class="contents-close" onClick={() => setActiveContents(false)}>close</button><nav aria-label="Article contents"><button onClick={() => scrollRef.current?.scrollTo({ top: 0 })}>top</button>{sections.map((section) => <button class={section.level === 3 ? "nested-section" : ""} onClick={() => articleHost.current?.querySelector(`#${CSS.escape(section.id)}`)?.scrollIntoView()}>{section.text}</button>)}</nav></aside>}
        <div class="article-scroll" ref={scrollRef} aria-label="Article"><article class="wiki-page wiki-article"><main id="content" class="mw-body"><header class="mw-body-header vector-page-titlebar no-font-mode-scale"><h1 id="firstHeading" class="firstHeading mw-first-heading"><span class="mw-page-title-main">{article.title}</span></h1></header><div id="bodyContent" class="vector-body" aria-labelledby="firstHeading"><div id="mw-content-text" class="mw-body-content"><div class="wiki-body mw-content-ltr mw-parser-output" lang="en" dir="ltr" ref={articleHost}/></div></div></main><p class="article-credit">From Wikipedia, CC BY-SA 4.0.</p></article></div>
      </div>
      {settings.hudPosition === "bottom" && runBar(settings, pair, steps, desc, currentTime, sections, activeContents, setActiveContents, end)}
    </div> : page === "play" ? <main class={`play-area ${zen ? "zen-area" : ""}`}>
      {zen && <button class="zen-label" onClick={() => setModeOverride("sprint")} title="Leave zen mode (z)">zen mode</button>}
      {phase === "done" && result && <p class="last-result"><strong>{result.from}</strong> to <strong>{result.to}</strong> · {result.outcome === "finished" ? "in" : "failed after"} <em>{formatTime(result.timeMs, settings.timerDecimals)}s</em> · {result.steps.length - 1} clicks{result.daily ? " · daily" : ""}</p>}
      {phase === "done" && result && <div class="result-actions"><button class="plain-button" onClick={() => void copyText(`${result.from} → ${result.to} · ${formatTime(result.timeMs, settings.timerDecimals)}s · ${result.steps.length - 1} clicks\n${challengeUrl(result.from, result.to)}`, "Result copied.")}>copy result</button><button class="plain-button" onClick={() => void copyText(challengeUrl(result.from, result.to), "Challenge link copied.")}>copy link</button></div>}
      {dailyPair && pair.from === dailyPair.from && pair.to === dailyPair.to && <p class="daily-line">daily pair{stats.streak ? ` · ${stats.streak}-day streak` : ""}</p>}
      {phase === "done" && result && settings.optimalRoute && <RouteGraph key={result.id} result={result} legacyBroken={legacyRuns.has(result.id)} ensureLegacy={(run) => void ensureLegacyChecked([run])} />}
      <section class="pair-picker" aria-label="Choose articles">
        <div class="pair-end"><span class="side-label">from</span><div class="title-wrap"><input aria-label="Start article" placeholder="start article" value={pair.from} onInput={(e) => { const value = (e.currentTarget as HTMLInputElement).value; setPair((p) => ({ ...p, from: value })); setQuery(value); }} onKeyDown={(e) => { if (e.key === "Enter") void start(); }} /><p class="byline">{settings.descriptions ? desc.from : ""}</p>{query === pair.from && suggestions.length > 0 && <div class="suggestions">{suggestions.map((title) => <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setPair((p) => ({ ...p, from: title })); setQuery(""); setSuggestions([]); }}>{title}</button>)}</div>}</div></div>
        <div class="pair-end"><span class="side-label">to</span><div class="title-wrap"><input class="target-input" aria-label="Target article" placeholder="target article" value={pair.to} onInput={(e) => { const value = (e.currentTarget as HTMLInputElement).value; setPair((p) => ({ ...p, to: value })); setQuery(value); }} onKeyDown={(e) => { if (e.key === "Enter") void start(); }} /><p class="byline">{settings.descriptions ? desc.to : ""}</p>{query === pair.to && suggestions.length > 0 && <div class="suggestions">{suggestions.map((title) => <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setPair((p) => ({ ...p, to: title })); setQuery(""); setSuggestions([]); }}>{title}</button>)}</div>}</div></div>
        <div class="pair-actions"><button class="button primary" disabled={loading} onClick={() => void start()}>{mode === "zen" ? "go" : "start"} <span aria-hidden>→</span></button><button class="plain-button" onClick={() => void deal()}>{mode === "zen" ? "skip" : "random"}</button><button class="plain-button" onClick={() => void dealDaily()}>daily</button><button class="plain-button" disabled={!pair.from || !pair.to} onClick={() => void copyText(challengeUrl(), "Challenge link copied.")}>copy link</button></div>
      </section>
      {settings.keyHints && <p class="key-hints"><kbd>enter</kbd> {mode === "zen" ? "go" : "start"}{settings.newPairKey !== "off" && <span><kbd>{settings.newPairKey}</kbd> random pair</span>}<span><kbd>z</kbd> {mode === "zen" ? "sprint" : "zen mode"}</span></p>}
    </main> : null}
    {page === "settings" && phase !== "running" && <SettingsView settings={settings} onChange={update} onReplaceSettings={(next) => { preparedPair.current = null; preparingPair.current = null; setSettings(next); setPair({ from: "", to: "" }); window.clearTimeout(saveTimer.current); saveTimer.current = window.setTimeout(() => void saveSettings(JSON.stringify(next)).catch(() => {}), 650); }} onClearRuns={() => { setRuns([]); void clearCloudRuns(); }}/>} 
    {page === "about" && phase !== "running" && <main class="content-page"><h1>about</h1><p>Wikipedia speedrunning. Get from one article to another using only links, as fast as you can.</p><p>Choose your start and target, then follow links in Wikipedia until you reach it. Your time and route are saved automatically.</p><p><a href="https://en.wikipedia.org/wiki/Wikipedia:Vital_articles/Level_3" target="_blank" rel="noreferrer">Popular article list</a> · <a href="https://en.wikipedia.org" target="_blank" rel="noreferrer">Wikipedia</a></p></main>}
    {page === "profile" && phase !== "running" && <main class="content-page"><h1>profile</h1><div class="account-panel"><div><strong>{auth.isSignedIn ? `Signed in as ${auth.displayName || "Google account"}` : "Using this browser"}</strong><p>{auth.isSignedIn ? "Your runs and settings sync across devices." : "Play without an account, or sign in to keep runs and settings across devices."}</p></div>{auth.isSignedIn ? <button class="button" onClick={() => void signOut()}>sign out</button> : <SignInWithGoogle class="button primary"/>}</div><dl class="stats-list"><div><dt>runs</dt><dd>{stats.total}</dd></div><div><dt>reached target</dt><dd>{stats.wins}</dd></div><div><dt>win rate</dt><dd>{stats.winRate}%</dd></div><div><dt>best time</dt><dd>{stats.bestTime === null ? "—" : `${formatTime(stats.bestTime, settings.timerDecimals)}s${stats.bestTimeId && legacyRuns.has(stats.bestTimeId) ? " · legacy" : ""}`}</dd></div><div><dt>recent median</dt><dd>{stats.recentMedian === null ? "—" : `${formatTime(stats.recentMedian, settings.timerDecimals)}s`}</dd></div><div><dt>fewest clicks</dt><dd>{stats.bestClicks ?? "—"}</dd></div><div><dt>daily streak</dt><dd>{stats.streak}</dd></div><div><dt>best streak</dt><dd>{stats.best}</dd></div></dl><div class="mode-stats"><p>sprint · {stats.sprint.total} runs · {stats.sprint.percent}% reached</p><p>zen · {stats.zen.total} runs · {stats.zen.percent}% reached</p></div><div class="history-list"><h2>recent runs</h2>{runs.slice(0, 30).map((run) => <div class="history-row"><span>{run.from} → {run.to}</span><span>{run.outcome === "finished" ? `${formatTime(run.timeMs, settings.timerDecimals)}s` : run.outcome}{run.outcome === "finished" && stats.bestByPair.get(`${run.from}→${run.to}`) === run.timeMs && <span class={`pb-badge${legacyRuns.has(run.id) ? " legacy" : ""}`} title={legacyRuns.has(run.id) ? "This route no longer exists on Wikipedia" : undefined}>{legacyRuns.has(run.id) ? "legacy" : "PB"}</span>}</span><span>{run.steps.length - 1} clicks</span></div>)}</div>{runs.length > 0 && <button class="plain-button danger" onClick={() => { setRuns([]); void clearCloudRuns(); }}>clear run history</button>}</main>}
    {!zen && phase !== "running" && page !== "profile" && <footer class="footer"><a href="https://en.wikipedia.org" target="_blank" rel="noreferrer">articles from Wikipedia</a><span>inspired by <a href="https://monkeytype.com" target="_blank" rel="noreferrer">MonkeyType</a></span><button onClick={() => setPage("settings")}>{activeThemeName} theme</button></footer>}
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
      const response = await fetch("https://api.sixdegreesofwikipedia.com/paths", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: yourTitles[0], target: yourTitles[yourTitles.length - 1] }) });
      if (!response.ok) throw new Error("lookup failed");
      const data = await response.json() as { paths: number[][]; pages: Record<string, { title: string }> };
      const paths = data.paths.map((path) => path.map((id) => data.pages[id]?.title ?? ""));
      setOptimal(paths[0] ?? null);
      setOptimalTotal(data.paths.length);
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
          {(optimal ?? []).slice(0, -1).map((from, i) => renderEdge({ from, to: optimal[i + 1], kind: "optimal" }, `M ${xFor(i)} ${yOpt} L ${xFor(i + 1)} ${yOpt}`, `optimal-${i}`))}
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

