import { SignInWithGoogle, createClient, signOut, useAuth } from "lakebed/client";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type app from "../server/index";
import popular from "../lib/popular.json";
import { styles } from "./style";

const client = createClient<typeof app>();
type Page = "play" | "settings" | "about" | "profile";
type Mode = "sprint" | "zen";
type Outcome = "finished" | "quit" | "time" | "clicks";
type Step = { title: string; at: number };
type Run = { id: string; from: string; to: string; mode: Mode; startedAt: number; timeMs: number; outcome: Outcome; steps: Step[] };
type Settings = { defaultMode: Mode; pool: "popular" | "wide" | "anything"; avoidDirect: boolean; highlightTarget: boolean; descriptions: boolean; theme: "lamplight" | "newsprint" | "serika dark"; timeLimit: number; clickLimit: number };
type Article = { title: string; html: string; links: string[] };
const DEFAULTS: Settings = { defaultMode: "sprint", pool: "popular", avoidDirect: true, highlightTarget: false, descriptions: true, theme: "lamplight", timeLimit: 0, clickLimit: 0 };
const themes = {
  lamplight: ["#2b2c2e", "#232426", "#85878c", "#dcd8cc", "#f0b43c", "#e0605e"],
  newsprint: ["#e8e4da", "#dad5c8", "#78736a", "#2d2b28", "#b3421f", "#a8201a"],
  "serika dark": ["#323437", "#2c2e31", "#8b8e92", "#d1d0c5", "#e2b714", "#ca4754"],
} as const;
const KEY = "wikisprint.lakebed.v1";
const API = "https://en.wikipedia.org/w/api.php";
const descriptions = new Map<string, Promise<string>>();
const cleanTitle = (s: string) => s.replace(/_/g, " ").replace(/\s+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());
const articleFromHref = (href: string) => {
  const match = href.match(/^(?:https?:)?(?:\/\/en\.wikipedia\.org)?\/wiki\/([^?#]+)/);
  if (!match) return null;
  try {
    const title = cleanTitle(decodeURIComponent(match[1]));
    return /^(Talk|User|Wikipedia|WP|File|MediaWiki|Template|Help|Category|Portal|Draft|Special|Media):/i.test(title) ? null : title;
  } catch { return null; }
};
async function wikiQuery<T>(params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  const response = await fetch(`${API}?${query}`);
  if (!response.ok) throw new Error("Can't reach Wikipedia. Check your connection.");
  return response.json() as Promise<T>;
}
async function loadArticle(title: string): Promise<Article> {
  const data = await wikiQuery<{ parse?: { title: string; text: string }; error?: { code: string } }>({ action: "parse", page: title, redirects: "1", prop: "text", disableeditsection: "1", disablelimitreport: "1", disabletoc: "1", maxage: "3600", smaxage: "3600" });
  if (!data.parse) throw new Error(data.error?.code === "missingtitle" ? `Wikipedia has no article called “${title}”.` : "Wikipedia couldn't open that article.");
  const body = new DOMParser().parseFromString(data.parse.text, "text/html").body.firstElementChild as HTMLElement;
  const links = new Set<string>();
  for (const link of body.querySelectorAll("a")) {
    const href = link.getAttribute("href") ?? "";
    if (href.startsWith("#")) continue;
    const target = articleFromHref(href);
    link.removeAttribute("title");
    if (target) { link.dataset.article = target; links.add(target); }
    else { link.removeAttribute("href"); link.removeAttribute("target"); }
  }
  for (const image of body.querySelectorAll("img")) { image.loading = "lazy"; image.decoding = "async"; }
  return { title: data.parse.title, html: body.innerHTML, links: [...links] };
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
const readLocal = (): { runs: Run[]; settings: Settings } => {
  try { const value = JSON.parse(localStorage.getItem(KEY) ?? "{}"); return { runs: Array.isArray(value.runs) ? value.runs : [], settings: { ...DEFAULTS, ...value.settings } }; }
  catch { return { runs: [], settings: DEFAULTS }; }
};
const writeLocal = (runs: Run[], settings: Settings) => { try { localStorage.setItem(KEY, JSON.stringify({ runs: runs.slice(0, 500), settings })); } catch {} };
const formatTime = (ms: number) => (ms / 1000).toFixed(1);
const logo = <svg viewBox="0 0 40 24" class="logo" fill="none" aria-hidden="true"><path d="M6 18C10 4 18 4 20 12s10 8 14-6" stroke="var(--main)" stroke-width="3" stroke-linecap="round"/><circle cx="6" cy="18" r="4.5" fill="var(--sub)"/><circle cx="34" cy="6" r="4.5" fill="var(--main)"/></svg>;

export function App() {
  const auth = useAuth();
  const saved = useRef(readLocal());
  const cloud = client.useQuery("myData");
  const saveRun = client.useMutation("saveRun");
  const saveSettings = client.useMutation("saveSettings");
  const clearCloudRuns = client.useMutation("clearRuns");
  const [page, setPage] = useState<Page>("play");
  const [settings, setSettings] = useState<Settings>(saved.current.settings);
  const [runs, setRuns] = useState<Run[]>(saved.current.runs);
  const [mode, setMode] = useState<Mode>(saved.current.settings.defaultMode);
  const [pair, setPair] = useState({ from: "", to: "" });
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [article, setArticle] = useState<Article | null>(null);
  const [desc, setDesc] = useState({ from: "", to: "" });
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [startedAt, setStartedAt] = useState(0);
  const [steps, setSteps] = useState<Step[]>([]);
  const [result, setResult] = useState<Run | null>(null);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [now, setNow] = useState(Date.now());
  const articleHost = useRef<HTMLDivElement>(null);
  const articleCache = useRef(new Map<string, Article>());
  const identityLoaded = useRef(false);
  const saveTimer = useRef<number>();
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const [bg, alt, sub, text, main, error] = themes[settings.theme];
    const root = document.documentElement;
    Object.assign(root.style, { "--bg": bg, "--alt": alt, "--sub": sub, "--text": text, "--main": main, "--error": error });
    root.dataset.scheme = settings.theme === "newsprint" ? "light" : "dark";
    root.dataset.article = "theme";
  }, [settings.theme]);
  useEffect(() => { writeLocal(runs, settings); }, [runs, settings]);
  useEffect(() => {
    if (!cloud || identityLoaded.current) return;
    identityLoaded.current = true;
    const serverRuns = cloud.runs.map((payload) => { try { return JSON.parse(payload) as Run; } catch { return null; } }).filter((run): run is Run => !!run);
    const merged = [...new Map([...serverRuns, ...saved.current.runs].map((run) => [run.id, run])).values()].sort((a, b) => b.startedAt - a.startedAt).slice(0, 500);
    setRuns(merged);
    if (JSON.stringify(merged) !== JSON.stringify(serverRuns)) for (const run of merged) void saveRun(run.id, run.startedAt, JSON.stringify(run)).catch(() => {});
    if (cloud.settings) {
      try { const synced = { ...DEFAULTS, ...JSON.parse(cloud.settings) }; setSettings(synced); setMode(synced.defaultMode); }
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
    const banned = new Set<string>();
    for (const link of articleHost.current.querySelectorAll<HTMLAnchorElement>("a[data-article]")) {
      link.dataset.target = String(settings.highlightTarget && link.dataset.article === pair.to);
      link.onclick = (event) => { event.preventDefault(); void move(link.dataset.article ?? ""); };
    }
  }, [article, pair.to, settings.highlightTarget]);
  useEffect(() => {
    if (!pair.from || !pair.to) return;
    if (phase === "running" || mode !== "zen") return;
    Promise.all([description(pair.from), description(pair.to)]).then(([from, to]) => setDesc({ from, to })).catch(() => {});
  }, [pair.from, pair.to, mode]);
  useEffect(() => {
    if (phase !== "idle" || pair.from) return;
    void deal();
  }, [pair.from, phase]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.matches("input, textarea, select");
      if (event.key.toLowerCase() === "z" && !typing && phase !== "running") { setMode((current) => current === "zen" ? "sprint" : "zen"); return; }
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Enter" && phase === "idle") { event.preventDefault(); void start(); }
      if (event.key === "Escape" && phase !== "running") { event.preventDefault(); void deal(); }
      if (event.key === "Escape" && phase === "running") { event.preventDefault(); end("quit"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, pair, article, steps, mode]);

  async function deal() {
    setLoading(true); setNotice(""); setPhase("idle"); setArticle(null); setResult(null); setDesc({ from: "", to: "" });
    try {
      let from = "", to = "";
      for (let attempt = 0; attempt < 10; attempt++) {
        if (settings.pool === "anything") {
          const random = await wikiQuery<{ query: { random: { title: string }[] } }>({ action: "query", list: "random", rnnamespace: "0", rnminsize: "4000", rnlimit: "2" });
          [from, to] = random.query.random.map((entry) => entry.title);
        } else {
          const source = settings.pool === "wide" ? await fetch("/pools/wide.json").then((r) => r.json() as Promise<string[]>) : popular as string[];
          from = choose(source); to = choose(source.filter((title) => title !== from));
        }
        const first = await loadArticle(from); const last = await loadArticle(to);
        if (!settings.avoidDirect || !first.links.includes(last.title)) {
          const bylines = settings.descriptions ? await Promise.all([description(first.title), description(last.title)]) : ["", ""];
          setPair({ from: first.title, to: last.title }); setDesc({ from: bylines[0], to: bylines[1] });
          articleCache.current.set(first.title, first); articleCache.current.set(last.title, last);
          break;
        }
      }
    } catch (error) { setNotice(error instanceof Error ? error.message : "Couldn't choose a pair."); }
    setLoading(false);
  }
  async function start() {
    if (!pair.from || !pair.to || loading) return;
    setLoading(true);
    try {
      const first = articleCache.current.get(pair.from) ?? await loadArticle(pair.from);
      const last = articleCache.current.get(pair.to) ?? await loadArticle(pair.to);
      articleCache.current.set(first.title, first); articleCache.current.set(last.title, last);
      const time = Date.now(); setStartedAt(time); setSteps([{ title: first.title, at: 0 }]); setArticle(first); setPhase("running"); setPage("play");
      document.documentElement.classList.add("in-run");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Couldn't open that article."); }
    setLoading(false);
  }
  async function move(title: string) {
    if (phase !== "running" || loading || !title) return;
    setLoading(true);
    try {
      const next = articleCache.current.get(title) ?? await loadArticle(title);
      articleCache.current.set(next.title, next);
      const nextSteps = [...steps, { title: next.title, at: Date.now() - startedAt }]; setSteps(nextSteps); setArticle(next);
      if (next.title === pair.to) end("finished", Date.now() - startedAt, nextSteps);
      else if (settings.clickLimit && nextSteps.length - 1 >= settings.clickLimit) end("clicks", Date.now() - startedAt, nextSteps);
      else {
        for (const ahead of next.links.slice(0, 12)) if (!articleCache.current.has(ahead)) void loadArticle(ahead).then((item) => articleCache.current.set(item.title, item)).catch(() => {});
      }
    } catch (error) { setNotice(error instanceof Error ? error.message : "Couldn't open that article."); }
    setLoading(false);
  }
  function end(outcome: Outcome, timeMs = Date.now() - startedAt, finalSteps = steps) {
    if (phase !== "running") return;
    const run: Run = { id: crypto.randomUUID(), from: pair.from, to: pair.to, mode, startedAt, timeMs: Math.round(timeMs), outcome, steps: finalSteps };
    const nextRuns = [run, ...runs].slice(0, 500); setRuns(nextRuns); setResult(run); setPhase("done"); setArticle(null); setNotice(""); document.documentElement.classList.remove("in-run");
    void saveRun(run.id, run.startedAt, JSON.stringify(run)).catch((error) => setNotice(error instanceof Error ? error.message : "Run saved here, but cloud sync failed."));
    if (mode === "zen") { window.setTimeout(() => void deal(), 30); }
  }
  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    const next = { ...settings, [key]: value }; setSettings(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveSettings(JSON.stringify(next)).catch((error) => setNotice(error instanceof Error ? error.message : "Settings sync failed.")), 650);
  }
  const currentTime = phase === "running" ? Math.max(0, now - startedAt) : 0;
  const counts = useMemo(() => ({ total: runs.length, wins: runs.filter((run) => run.outcome === "finished").length }), [runs]);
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
        <button class="nav-button zen-toggle" aria-pressed={mode === "zen"} onClick={() => setMode(mode === "zen" ? "sprint" : "zen")}>zen</button>
      </nav>
      <button class="nav-button account-link" onClick={() => setPage("profile")}>{auth.isSignedIn ? (auth.displayName || "profile") : "account"}</button>
    </header>}
    {notice && <p class="notice" role="status">{notice}</p>}
    {phase === "running" && page === "play" && article ? <div class="run-screen">
      <header class="run-bar"><span class="run-target">to <strong>{pair.to}</strong></span><span class="run-count">{steps.length - 1} clicks</span><span class="run-clock">{formatTime(currentTime)}s</span><button class="plain-button" onClick={() => end("quit")} aria-label="Quit run">quit</button></header>
      <div class="article-scroll" ref={scrollRef} aria-label="Article"><article class="wiki-page"><h1>{article.title}</h1><div class="wiki-body mw-content-ltr" lang="en" ref={articleHost}/><p class="article-credit">From Wikipedia, CC BY-SA 4.0.</p></article></div>
    </div> : page === "play" ? <main class={`play-area ${zen ? "zen-area" : ""}`}>
      {zen && <button class="zen-label" onClick={() => setMode("sprint")} title="Leave zen (z)">zen</button>}
      {phase === "done" && result && <p class="last-result"><strong>{result.from}</strong> to <strong>{result.to}</strong> · {result.outcome === "finished" ? "in" : "failed after"} <em>{formatTime(result.timeMs)}s</em> · {result.steps.length - 1} clicks</p>}
      <section class="pair-picker" aria-label="Choose articles">
        <div class="pair-end"><span class="side-label">from</span><div class="title-wrap"><input aria-label="Start article" placeholder="start article" value={pair.from} onInput={(e) => { const value = (e.currentTarget as HTMLInputElement).value; setPair((p) => ({ ...p, from: value })); setQuery(value); }} onKeyDown={(e) => { if (e.key === "Enter") void start(); }} /><p class="byline">{settings.descriptions ? desc.from : ""}</p>{query === pair.from && suggestions.length > 0 && <div class="suggestions">{suggestions.map((title) => <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setPair((p) => ({ ...p, from: title })); setQuery(""); setSuggestions([]); }}>{title}</button>)}</div>}</div></div>
        <div class="pair-end"><span class="side-label">to</span><div class="title-wrap"><input class="target-input" aria-label="Target article" placeholder="target article" value={pair.to} onInput={(e) => { const value = (e.currentTarget as HTMLInputElement).value; setPair((p) => ({ ...p, to: value })); setQuery(value); }} onKeyDown={(e) => { if (e.key === "Enter") void start(); }} /><p class="byline">{settings.descriptions ? desc.to : ""}</p>{query === pair.to && suggestions.length > 0 && <div class="suggestions">{suggestions.map((title) => <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setPair((p) => ({ ...p, to: title })); setQuery(""); setSuggestions([]); }}>{title}</button>)}</div>}</div></div>
        <div class="pair-actions"><button class="button primary" disabled={loading} onClick={() => void start()}>{mode === "zen" ? "go" : "start"} <span aria-hidden>→</span></button><button class="plain-button" onClick={() => void deal()}>{mode === "zen" ? "skip" : "random"}</button></div>
      </section>
      <p class="key-hints"><kbd>enter</kbd> {mode === "zen" ? "go" : "start"}<span><kbd>esc</kbd> random pair</span><span><kbd>z</kbd> {mode === "zen" ? "sprint" : "zen"}</span></p>
    </main> : null}
    {page === "settings" && phase !== "running" && <main class="content-page"><h1>settings</h1><section class="settings-group"><h2>game</h2><SettingRow title="default mode" description="Zen starts with a pair and moves straight to the next one when you finish."><Choice value={settings.defaultMode} choices={[["sprint", "sprint"], ["zen", "zen"]]} onChange={(v) => update("defaultMode", v as Mode)}/></SettingRow><SettingRow title="article pool" description="Choose where random start and target articles come from."><Choice value={settings.pool} choices={[["popular", "popular"], ["wide", "10,000 articles"], ["anything", "all of Wikipedia"]]} onChange={(v) => update("pool", v as Settings["pool"])}/></SettingRow><SettingRow title="skip one-click pairs" description="Keep the target from linking directly from the start article."><button class="choice" aria-pressed={settings.avoidDirect} onClick={() => update("avoidDirect", !settings.avoidDirect)}>{settings.avoidDirect ? "on" : "off"}</button></SettingRow><SettingRow title="time limit" description="Fail a run when the clock reaches this limit."><select value={settings.timeLimit} onChange={(e) => update("timeLimit", Number((e.currentTarget as HTMLSelectElement).value))}><option value="0">off</option><option value="60">1 minute</option><option value="120">2 minutes</option><option value="180">3 minutes</option><option value="300">5 minutes</option></select></SettingRow><SettingRow title="click limit" description="Fail a run when you exceed the selected number of links."><select value={settings.clickLimit} onChange={(e) => update("clickLimit", Number((e.currentTarget as HTMLSelectElement).value))}><option value="0">off</option>{[4, 6, 8, 10, 15].map((n) => <option value={n}>{n} clicks</option>)}</select></SettingRow><SettingRow title="highlight target links" description="Mark links that go straight to the target."><button class="choice" aria-pressed={settings.highlightTarget} onClick={() => update("highlightTarget", !settings.highlightTarget)}>{settings.highlightTarget ? "on" : "off"}</button></SettingRow><SettingRow title="article descriptions" description="Show Wikipedia's short description below the pair."><button class="choice" aria-pressed={settings.descriptions} onClick={() => update("descriptions", !settings.descriptions)}>{settings.descriptions ? "on" : "off"}</button></SettingRow></section><section class="settings-group"><h2>appearance</h2><SettingRow title="theme" description="Saved with your account and synced between devices."><Choice value={settings.theme} choices={[["lamplight", "lamplight"], ["newsprint", "newsprint"], ["serika dark", "serika dark"]]} onChange={(v) => update("theme", v as Settings["theme"])}/></SettingRow></section></main>}
    {page === "about" && phase !== "running" && <main class="content-page"><h1>about</h1><p>Wikipedia speedrunning. Get from one article to another using only links, as fast as you can.</p><p>Choose your start and target, then follow links in Wikipedia until you reach it. Your time and route are saved automatically.</p><p><a href="https://en.wikipedia.org/wiki/Wikipedia:Vital_articles/Level_3" target="_blank" rel="noreferrer">Popular article list</a> · <a href="https://en.wikipedia.org" target="_blank" rel="noreferrer">Wikipedia</a></p></main>}
    {page === "profile" && phase !== "running" && <main class="content-page"><h1>profile</h1><div class="account-panel"><div><strong>{auth.isSignedIn ? `Signed in as ${auth.displayName || "Google account"}` : "Using this browser"}</strong><p>{auth.isSignedIn ? "Your runs and settings sync across devices." : "Play without an account, or sign in to keep runs and settings across devices."}</p></div>{auth.isSignedIn ? <button class="button" onClick={() => void signOut()}>sign out</button> : <SignInWithGoogle class="button primary"/>}</div><dl class="stats-list"><div><dt>runs</dt><dd>{counts.total}</dd></div><div><dt>reached target</dt><dd>{counts.wins}</dd></div></dl><div class="history-list"><h2>recent runs</h2>{runs.slice(0, 30).map((run) => <div class="history-row"><span>{run.from} → {run.to}</span><span>{run.outcome === "finished" ? `${formatTime(run.timeMs)}s` : run.outcome}</span><span>{run.steps.length - 1} clicks</span></div>)}</div>{runs.length > 0 && <button class="plain-button danger" onClick={() => { setRuns([]); void clearCloudRuns(); }}>clear run history</button>}</main>}
    {!zen && phase !== "running" && page !== "profile" && <footer class="footer"><a href="https://en.wikipedia.org" target="_blank" rel="noreferrer">articles from Wikipedia</a><button onClick={() => setPage("settings")}>{settings.theme} theme</button></footer>}
  </div>;
}

function SettingRow({ title, description, children }: { title: string; description: string; children: ComponentChildren }) {
  return <div class="setting-row"><div><h3>{title}</h3><p>{description}</p></div><div class="setting-control">{children}</div></div>;
}
function Choice({ value, choices, onChange }: { value: string; choices: [string, string][]; onChange: (value: string) => void }) {
  return <div class="choice-list">{choices.map(([key, label]) => <button class="choice" aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>)}</div>;
}
