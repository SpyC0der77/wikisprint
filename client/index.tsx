import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import popular from "../lib/popular.json";
import { THEMES, isDark } from "../shared/themes";
import { checkRun } from "./sync";
import { serverStamp } from "./clock";
import { RaceHud, RacePage, raceStyles } from "./race";
import { ArticleSearch } from "./article-search";
import { ARTICLE_FONTS, UI_FONTS, type Settings } from "./settings-data";
import { SettingsView } from "./settings-view";
import { cachedArticle, cleanTitle, loadArticle, prefetchArticle } from "./wiki";
import { api, useAction, useMutation, useQuery } from "./api";
import { Link, pathFor, pairUrl, routeFromPath, setNavigate, type Page, type Route } from "./routing";
import { checkPair, dailyPairFor, description, pairFromUrl, readList, wikiQuery } from "./pairs";
import {
  boardForRun, choose, computeStats, dailyBoard, dayKey, formatTime, pairSettingsKey, pbCandidates, rulesLabel, runEnds, runRules, shareText,
  type DailyPair, type Mode, type Outcome, type PreparedPair, type Rules, type Run, type Step,
} from "./model";
import { isDarkColor } from "./display";
import { readLocal, writeLocal } from "./storage";
import { useCloudSync } from "./use-cloud-sync";
import { useRun } from "./use-run";
import { BoardBadgeContext, ModeSwitch, ArrowRightIcon, NotFoundPage } from "./ui";
import { RankingBadge } from "./ranking-badge";
import { AccountPage } from "./pages/account-page";
import { PairPage } from "./pages/pair-page";
import { RunPage } from "./pages/run-page";
import { ResultPage } from "./pages/result-page";
import { LeaderboardsPage } from "./pages/leaderboards-page";
import { AboutPage } from "./pages/about-page";
import { NotificationsPage } from "./social/notifications-page";
import { FriendsPage } from "./social/friends-page";
import { PlayerPage } from "./social/player-page";
import { useSocial } from "./social/presence";
import { socialStyles } from "./social/styles";

const logo = <svg viewBox="0 0 40 24" class="logo" fill="none" aria-hidden="true"><path d="M6 18C10 4 18 4 20 12s10 8 14-6" stroke="var(--main)" stroke-width="3" stroke-linecap="round"/><circle cx="6" cy="18" r="4.5" fill="var(--sub)"/><circle cx="34" cy="6" r="4.5" fill="var(--main)"/></svg>;

export function App({ auth }: { auth: { userId: string; isSignedIn: boolean; displayName: string } }) {
  const saved = useRef(useMemo(() => readLocal(auth.userId, auth.isSignedIn), [auth.userId]));
  const [route, setRoute] = useState<Route>(() => routeFromPath(location.pathname));
  const page = route.page;
  const [settings, setSettings] = useState<Settings>(saved.current.settings);
  const [runs, setRuns] = useState<Run[]>(saved.current.runs);
  const { outbox, clearAllRuns, serverLegacyAt, identityLoaded, cloudLoaded } = useCloudSync({ signedIn: auth.isSignedIn, runs, setRuns, setSettings, saved });

  const [dailyPlace, setDailyPlace] = useState<{ date: string; rules: Rules; rank: number; total: number } | null>(null);
  const [checkingRuns, setCheckingRuns] = useState<ReadonlySet<string>>(() => new Set());
  const [modeOverride, setModeOverride] = useState<Mode | null>(null);
  const mode = modeOverride ?? settings.defaultMode;
  const [pair, setPair] = useState(pairFromUrl);
  const [dailyPair, setDailyPair] = useState<DailyPair | null>(null);
  const pendingReplay = useRef(false);
  // Races: raceCode is the race on screen or being run; racing holds its code only while that race's run is live.
  const [raceCode, setRaceCode] = useState<string | null>(null);
  const racing = useRef<string | null>(null);
  const [raceRules, setRaceRules] = useState<Rules | null>(null);
  const [raceOffset, setRaceOffset] = useState(0);
  const [raceBusy, setRaceBusy] = useState(false);
  const [raceError, setRaceError] = useState("");
  const raceKey = route.page === "race" ? route.code ?? "" : raceCode ?? "";
  const raceData = useQuery(api.races.race, raceKey ? { code: raceKey } : "skip");
  const createRace = useMutation(api.races.createRace);
  const joinRace = useMutation(api.races.joinRace);
  const leaveRace = useMutation(api.races.leaveRace);
  const startRace = useMutation(api.races.startRace);
  const raceProgress = useMutation(api.races.raceProgress);
  const raceFinish = useAction(api.races.raceFinish);
  const launchedRaces = useRef<Set<string>>(new Set());
  const progressSentAt = useRef(0);
  const progressTimer = useRef<number | undefined>(undefined);
  const activeRules: Rules = raceRules ?? settings.rules;
  const pairView = route.page === "pair" && route.from && route.to ? { from: route.from, to: route.to } : null;
  const [pairMenuOpen, setPairMenuOpen] = useState(false);
  const dailyBoardData = useQuery(api.game.leaderboard, dailyPair && pair.from === dailyPair.from && pair.to === dailyPair.to ? { board: dailyBoard(dailyPair.date, settings.rules) } : "skip");
  const [desc, setDesc] = useState({ from: "", to: "" });
  const checkingLegacy = useRef<Set<string>>(new Set());
  const pushedLegacy = useRef<Set<string>>(new Set());
  const [notice, setNotice] = useState("");
  const [noticeLeaving, setNoticeLeaving] = useState(false);
  const [systemDark, setSystemDark] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches);
  const activePairSettingsKey = useRef(pairSettingsKey(settings));
  activePairSettingsKey.current = pairSettingsKey(settings);
  // Bumped by every deal, so a slow random deal can't replace a pair picked after it started.
  const dealSeq = useRef(0);
  const preparedPair = useRef<{ key: string; value: PreparedPair } | null>(null);
  const preparingPair = useRef<{ key: string; promise: Promise<PreparedPair> } | null>(null);
  const quitKeyAt = useRef(0);
  const pendingKeyAction = useRef<"new" | "replay">("new");
  const [shielded, setShielded] = useState(false);
  const wasShielded = useRef(false);

  function go(next: Route, replace = false) {
    const path = pathFor(next);
    if (path !== location.pathname || location.search) history[replace ? "replaceState" : "pushState"](null, "", path);
    setPairMenuOpen(false);
    if (pathFor(route) !== path) window.scrollTo(0, 0);
    setRoute(next);
  }
  const setPage = (next: Page) => go({ page: next });
  setNavigate(go);

  const {
    phase, article, result, steps, currentTime, runTheme, loading, setLoading, activeContents, setActiveContents, sections,
    articleHost, scrollRef, start, move, end, startRaceRun, reset,
  } = useRun({
    settings,
    pair,
    activeRules,
    mode,
    dailyPair,
    setNotice,
    setRuns,
    onOpenPlay: () => setPage("play"),
    onSave: (run) => void saveFinishedRun(run),
    onStep: (nextSteps, next) => { if (racing.current && next.title !== pair.to) sendRaceProgress(racing.current, nextSteps.length - 1, next.title); },
    onEnd: (run, outcome) => {
      const code = racing.current;
      if (!code) {
        // Zen keeps rolling into another pair; every other run opens its own result page.
        if (run.mode !== "zen") go({ page: "result", id: run.id }, true);
        return false;
      }
      racing.current = null;
      window.clearTimeout(progressTimer.current);
      setRaceRules(null);
      void raceFinish({ code, outcome, payload: JSON.stringify(run) }).catch((error) => setNotice(error instanceof Error ? error.message : "Couldn't report your finish to the race."));
      go({ page: "race", code });
      return true;
    },
    onNewPairAfterZen: () => void deal(),
  });

  const social = useSocial(phase === "running" || !!notice);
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
    const label = pairView ? `${pairView.from} → ${pairView.to}` : page === "profile" ? "account" : page === "player" ? "profile" : page === "missing" ? "not found" : page === "race" ? "race" : page === "play" ? "" : page;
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
  useEffect(() => { writeLocal(auth.userId, auth.isSignedIn, runs, settings); }, [runs, settings]);
  useEffect(() => { void dailyPairFor(dayKey()).then((daily) => setDailyPair((current) => current ?? daily)).catch(() => {}); }, []);
  useEffect(() => { if (pendingReplay.current && page === "play" && phase !== "running" && pair.from && pair.to) { pendingReplay.current = false; void start(); } }, [page, pair, phase]);
  // Leaving a finished run for play puts the page back in pair-picker mode.
  useEffect(() => { if (page === "play" && phase === "done") reset(); }, [page, phase]);
  useEffect(() => {
    if (!notice) return;
    setNoticeLeaving(false);
    const leave = window.setTimeout(() => setNoticeLeaving(true), 4200);
    const clear = window.setTimeout(() => setNotice(""), 4500);
    return () => { window.clearTimeout(leave); window.clearTimeout(clear); };
  }, [notice]);
  useEffect(() => { void serverStamp(); }, []);
  // Whenever runs change (load, cloud merge, a finished run), recheck PB candidates whose verdict is stale.
  useEffect(() => { void ensureLegacyChecked(pbCandidates(runs)); }, [runs]);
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
      setNotice(`Find in page is off in ${rulesLabel(activeRules)} mode.`);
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
      const pairKey = settings.newPairKey === "esc" ? "Escape" : settings.newPairKey === "tab" ? "Tab" : null;
      if (event.key === pairKey && !typing) {
        event.preventDefault();
        const action = event.shiftKey ? "replay" : "new";
        if (phase === "running" && settings.confirmQuit && Date.now() - quitKeyAt.current > 1200) { quitKeyAt.current = Date.now(); pendingKeyAction.current = action; setNotice(`Press ${event.shiftKey ? "shift + " : ""}${settings.newPairKey} again to ${action === "replay" ? "replay" : "quit"}`); return; }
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
  }, [phase, pair, steps, mode, settings, page, pairView]);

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
    if (listTitles && listTitles.length < 2) throw new Error(`Couldn't find enough articles on "${forSettings.list}". Choose another list in settings.`);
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
    setNotice(""); reset();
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
    setNotice(""); reset(); setLoading(false);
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
  function copyRunResult(run: Run) {
    const { from, to } = runEnds(run);
    return copyText(shareText(run, settings.timerDecimals, pairUrl(from, to)), "Result copied.");
  }
  async function ensureLegacyChecked(candidates: Run[]) {
    for (const run of candidates) {
      if (checkingLegacy.current.has(run.id)) continue;
      const fresh = typeof run.legacyAt === "number" && Date.now() - run.legacyAt < 3 * 24 * 60 * 60 * 1000;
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
    reset();
    setPage("play");
  }
  function playDaily(daily: DailyPair, rules: Rules) {
    if (rules !== settings.rules) update("rules", rules);
    pendingReplay.current = true;
    setDailyPair(daily);
    setPair({ from: daily.from, to: daily.to });
    reset();
    setPage("play");
  }
  function replayRun(run: Run) {
    pendingReplay.current = true;
    setModeOverride(run.mode);
    if (runRules(run) !== settings.rules) update("rules", runRules(run));
    setPair({ from: run.steps[0]?.title ?? run.from, to: run.steps[run.steps.length - 1]?.title ?? run.to });
    reset();
    setPage("play");
    document.documentElement.classList.remove("in-run");
  }
  async function saveFinishedRun(run: Run) {
    const payload = JSON.stringify(run);
    const base = { runId: run.id, startedAt: run.startedAt, payload };
    const saving = outbox.addRun(base, "unknown");
    if (run.outcome !== "finished") return;
    setCheckingRuns((prev) => new Set(prev).add(run.id));
    const check = (await saving) ? await checkRun(run.id, payload) : null;
    setCheckingRuns((prev) => {
      const remaining = new Set(prev);
      remaining.delete(run.id);
      return remaining;
    });
    if (!check) {
      void outbox.addRun(base, "posting-failed", "Leaderboard verification was unavailable.");
      return;
    }
    if (!check.ranked) {
      if (check?.reason) setNotice(check.reason);
      void outbox.addRun(base, "unranked", check?.reason ?? "Leaderboard verification was unavailable.");
      return;
    }
    const daily = check.provisional ? undefined : check.places?.find((place) => place.board.includes("daily:"));
    if (daily?.rank && run.daily) setDailyPlace({ date: run.daily, rules: runRules(run), rank: daily.rank, total: daily.total });
    void outbox.addRun(base, check.provisional ? "pending" : check.status);
  }
  function sendRaceProgress(code: string, clicks: number, current: string) {
    window.clearTimeout(progressTimer.current);
    const gap = 350;
    const send = () => {
      progressSentAt.current = Date.now();
      void raceProgress({ code, clicks, current }).catch(() => {});
    };
    const wait = progressSentAt.current + gap - Date.now();
    if (wait <= 0) send(); else progressTimer.current = window.setTimeout(() => { if (racing.current === code) send(); }, wait);
  }
  async function newRace(from: string, to: string, rules: Rules = settings.rules, friendKey = "") {
    if (raceBusy || (!friendKey && (!from.trim() || !to.trim()))) return;
    setRaceBusy(true); setRaceError("");
    try {
      if (friendKey && (!from.trim() || !to.trim())) ({ from, to } = await preparePair(settings));
      const [first, last] = await Promise.all([loadArticle(from), loadArticle(to)]);
      if (first.title === last.title) throw new Error("Choose two different articles.");
      const code = await createRace({ from: first.title, to: last.title, rules, friendKey });
      if (friendKey) setNotice("Race invite sent.");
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
      racing.current = race.code;
      progressSentAt.current = 0;
      setRaceCode(race.code);
      setRaceRules(race.rules as Rules);
      setPair({ from: first.title, to: last.title });
      // Everyone's clock starts at the shared server start time, so a late arrival's timer is already running.
      startRaceRun(first, race.startsAt! - offset, stamp?.token ? { at: stamp.now, token: stamp.token } : null);
      go({ page: "play" });
    } catch (error) { launchedRaces.current.delete(race.code); setRaceError(error instanceof Error ? error.message : "Couldn't open the race's start article."); }
  }
  function update(key: keyof Settings, value: unknown) {
    setSettings((current) => {
      const extra: Partial<Settings> = {};
      if (key === "pageAppearance" && value !== "system" && current.theme !== "custom") {
        const wantDark = value === "dark";
        if (isDark(THEMES[current.theme]) !== wantDark) extra.theme = wantDark ? current.darkTheme : current.lightTheme;
      } else if (key === "theme" && value !== "custom") {
        const theme = THEMES[value as keyof typeof THEMES];
        if (isDark(theme)) extra.darkTheme = value as Settings["darkTheme"];
        else extra.lightTheme = value as Settings["lightTheme"];
      }
      const next = { ...current, [key]: value, ...extra } as Settings;
      outbox.setSettings(JSON.stringify(next));
      return next;
    });
    if (["pool", "list", "listFor", "avoidDirect", "banned", "descriptions"].includes(key as string)) preparedPair.current = null;
    if (["pool", "list", "listFor", "avoidDirect", "banned"].includes(key as string)) setPair({ from: "", to: "" });
  }
  const boardMine = dailyBoardData?.mine ?? null;
  const freshPlace = dailyPlace && dailyPair && dailyPlace.date === dailyPair.date && dailyPlace.rules === settings.rules ? dailyPlace : null;
  const dailyRank = freshPlace && (!boardMine || freshPlace.rank < boardMine.rank) ? freshPlace : boardMine;
  const stats = useMemo(() => computeStats(runs), [runs]);
  const resultRun = page === "result" && route.id ? runs.find((run) => run.id === route.id) ?? (result?.id === route.id ? result : null) : null;
  const unreadNotifications = useQuery(api.notifications.unread, {});
  const zen = page === "play" && mode === "zen" && phase !== "running";
  const badgeForBoard = (board: string) => {
    let best: Run | null = null;
    for (const run of runs)
      if (run.outcome === "finished" && boardForRun(run) === board && (!best || run.timeMs < best.timeMs)) best = run;
    if (!best) return null;
    const legacy = legacyRuns.has(best.id);
    const ranking = checkingRuns.has(best.id) ? { status: "checking" as const } : outbox.rankingFor(best.id);
    if (!legacy && ranking.status === "unknown") return null;
    return <RankingBadge ranking={ranking} legacyBroken={legacy} />;
  };
  return <BoardBadgeContext.Provider value={badgeForBoard}><div class={`app-shell ${zen || phase === "running" ? "bare-shell" : ""}`}>
    <style>{raceStyles + socialStyles}</style>
    {!zen && phase !== "running" && <header class="topbar">
      <Link class="brand" to={{ page: "play" }} aria-label="wikisprint home">{logo}<span>wikisprint</span></Link>
      <nav aria-label="Main navigation">
        <Link class="nav-button" to={{ page: "play" }} aria-current={page === "play" ? "page" : undefined}>play</Link>
        <Link class="nav-button" to={{ page: "leaderboards" }} aria-current={page === "leaderboards" ? "page" : undefined}>leaderboards</Link>
        <Link class="nav-button friends-nav" to={{ page: "friends" }} aria-current={page === "friends" ? "page" : undefined}>friends{social.online > 0 && <span class="online"> ● {social.online}</span>}</Link>
        <Link class="nav-button" to={{ page: "settings" }} aria-current={page === "settings" ? "page" : undefined}>settings</Link>
        <Link class="nav-button" to={{ page: "about" }} aria-current={page === "about" ? "page" : undefined}>about</Link>
      <button class="nav-button zen-toggle" aria-pressed={mode === "zen"} onClick={() => setModeOverride(mode === "zen" ? "sprint" : "zen")}>zen mode</button>
      </nav>
      <div class="account-controls">
        <Link class="nav-button notification-link" to={{ page: "notifications" }} aria-current={page === "notifications" ? "page" : undefined}
          aria-label={unreadNotifications ? "notifications, unread items" : "notifications, no unread items"}
          title={unreadNotifications ? "unread notifications" : "notifications"}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9M10 20h4" />
          </svg>
          {unreadNotifications && <span class="notification-dot" aria-hidden="true" />}
        </Link>
      <Link class="nav-button account-link" to={{ page: "profile" }} aria-current={page === "profile" ? "page" : undefined}>{auth.isSignedIn ? (auth.displayName || "account") : "account"}</Link>
      </div>
    </header>}
    {social.toast && <Link class="toast" to={{ page: "friends" }}><span role="status">{social.toast}</span></Link>}
    {page === "notifications" && phase !== "running" && <NotificationsPage signedIn={auth.isSignedIn} data={social} />}
    {page === "friends" && phase !== "running" && <FriendsPage signedIn={auth.isSignedIn} name={auth.displayName ?? ""} data={social} busy={raceBusy} invite={(key) => void newRace(pair.from, pair.to, settings.rules, key)} />}
    {page === "player" && phase !== "running" && <PlayerPage key={route.id} playerKey={route.id ?? ""} signedIn={auth.isSignedIn} decimals={settings.timerDecimals} />}
    {notice && <div key="notice" class={`toast${noticeLeaving ? " toast-leaving" : ""}`} role="status" aria-live="polite"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5h.01"/></svg><span>{notice}</span></div>}
    {phase === "running" && page === "play" && article ? <div class="run-screen">
      {settings.hudPosition === "top" && runBar(settings, pair, steps, desc, currentTime, sections, activeContents, setActiveContents, end)}
      {racing.current && raceData && raceData.code === racing.current && <RaceHud race={raceData} />}
      <div class="article-stage">
        {shielded && <div class="find-shield" role="status"><strong>Article hidden</strong><span>The page lost focus, so the article is hidden until you come back. Find in page is off in {rulesLabel(activeRules)} mode. The timer is still running.</span></div>}
        {settings.contents && <aside class={`contents-sidebar ${activeContents ? "contents-open" : ""}`}><button class="contents-close" onClick={() => setActiveContents(false)}>close</button><nav aria-label="Article contents"><button onClick={() => scrollRef.current?.scrollTo({ top: 0 })}>top</button>{sections.map((section) => <button class={section.level === 3 ? "nested-section" : ""} onClick={() => articleHost.current?.querySelector(`#${CSS.escape(section.id)}`)?.scrollIntoView()}>{section.text}</button>)}</nav></aside>}
        <div class="article-scroll" ref={scrollRef} aria-label="Article"><article class="wiki-page wiki-article"><main id="content" class="mw-body"><header class="mw-body-header vector-page-titlebar no-font-mode-scale"><h1 id="firstHeading" class="firstHeading mw-first-heading"><span class="mw-page-title-main">{article.title}</span></h1></header><div id="bodyContent" class="vector-body" aria-labelledby="firstHeading"><div id="mw-content-text" class="mw-body-content"><div class="wiki-body mw-content-ltr mw-parser-output" lang="en" dir="ltr" ref={articleHost}/></div></div></main><p class="article-credit">From Wikipedia, CC BY-SA 4.0.</p></article></div>
      </div>
      {settings.hudPosition === "bottom" && runBar(settings, pair, steps, desc, currentTime, sections, activeContents, setActiveContents, end)}
    </div> : page === "play" ? <main class={`play-area ${zen ? "zen-area" : ""}`}>
      {zen && <button class="zen-label" onClick={() => setModeOverride("sprint")} title="Leave zen mode (z)">zen mode</button>}
      {dailyPair && pair.from === dailyPair.from && pair.to === dailyPair.to && <p class="daily-line">{dailyPair.date === dayKey() ? "daily pair" : `daily pair · ${dailyPair.date}`}{stats.streak ? ` · ${stats.streak}-day streak` : ""}{dailyRank ? ` · ranked #${dailyRank.rank} of ${dailyRank.total}` : ""}</p>}
      <section class="pair-picker" aria-label="Choose articles">
        {!zen && <div class="play-mode-bar"><ModeSwitch value={settings.rules} onChange={(rules) => update("rules", rules)} /></div>}
        <div class="pair-end"><span class="side-label">from</span><div class="title-wrap"><ArticleSearch label="Start article" placeholder="Start article" value={pair.from} onInput={(value) => setPair((p) => ({ ...p, from: value }))} onPick={(title) => setPair((p) => ({ ...p, from: title }))} onEnter={() => void start()}/><p class="byline">{settings.descriptions ? desc.from : ""}</p></div></div>
        <div class="pair-end"><span class="side-label">to</span><div class="title-wrap"><ArticleSearch inputClass="target-input" label="Target article" placeholder="Target article" value={pair.to} onInput={(value) => setPair((p) => ({ ...p, to: value }))} onPick={(title) => setPair((p) => ({ ...p, to: title }))} onEnter={() => void start()}/><p class="byline">{settings.descriptions ? desc.to : ""}</p></div></div>
        <div class="pair-actions"><button class="button primary start-button" disabled={loading} onClick={() => void start()}>{mode === "zen" ? "Go" : "Start"} <ArrowRightIcon /></button><button class="plain-button" onClick={() => void deal()}>{mode === "zen" ? "Skip" : "Random"}</button><button class="plain-button" onClick={() => void dealDaily()}>Daily</button><div class="pair-menu"><button class="plain-button menu-toggle" aria-label="More options for this pair" aria-haspopup="menu" aria-expanded={pairMenuOpen} onClick={() => setPairMenuOpen((open) => !open)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></svg></button>{pairMenuOpen && <div class="pair-menu-list" role="menu">{pair.from.trim() && pair.to.trim() ? <Link role="menuitem" to={{ page: "pair", from: pair.from.trim(), to: pair.to.trim() }}>Pair page</Link> : <button role="menuitem" disabled>Pair page</button>}<button role="menuitem" disabled={!pair.from || !pair.to} onClick={() => { setPairMenuOpen(false); void copyText(challengeUrl(), "Challenge link copied."); }}>Copy link</button><button role="menuitem" disabled={!pair.from || !pair.to || raceBusy} onClick={() => { setPairMenuOpen(false); void newRace(pair.from, pair.to); }}>Race a friend</button></div>}</div></div>
      </section>
      {settings.keyHints && <p class="key-hints"><kbd>enter</kbd> {mode === "zen" ? "Go" : "Start"}{settings.newPairKey !== "off" && <span><kbd>{settings.newPairKey}</kbd> Random pair</span>}<span><kbd>z</kbd> {mode === "zen" ? "Sprint" : "Zen mode"}</span></p>}
    </main> : null}
    {page === "settings" && phase !== "running" && <SettingsView settings={settings} onChange={update} onReplaceSettings={(next) => { preparedPair.current = null; preparingPair.current = null; setSettings(next); setPair({ from: "", to: "" }); outbox.setSettings(JSON.stringify(next)); }} onClearRuns={clearAllRuns}/>} 
    {page === "pair" && phase !== "running" && pairView && <PairPage key={`${pairView.from}|${pairView.to}`} from={pairView.from} to={pairView.to} runs={runs} decimals={settings.timerDecimals} dailyPair={dailyPair} legacyRuns={legacyRuns} rules={settings.rules} onRules={(rules) => update("rules", rules)} onStart={startPair} onRace={(from, to) => void newRace(from, to)} onCopy={(from, to) => void copyText(pairUrl(from, to), "Pair link copied.")} />}
    {page === "run" && phase !== "running" && <RunPage run={runs.find((run) => run.id === route.id) ?? null} loaded={cloudLoaded} legacyBroken={legacyRuns.has(route.id ?? "")} decimals={settings.timerDecimals} raceBusy={raceBusy} ensureLegacy={(run) => void ensureLegacyChecked([run])} onReplay={replayRun} onCopyResult={(run) => void copyRunResult(run)} onCopyLink={(from, to) => void copyText(challengeUrl(from, to), "Pair link copied.")} onRace={(from, to, rules) => void newRace(from, to, rules)} />}
    {page === "result" && phase !== "running" && <ResultPage id={route.id ?? ""} run={resultRun} loaded={cloudLoaded} legacyBroken={legacyRuns.has(route.id ?? "")} decimals={settings.timerDecimals} optimalRoute={settings.optimalRoute} loading={loading} raceBusy={raceBusy} ensureLegacy={(run) => void ensureLegacyChecked([run])} onReplay={replayRun} onCopyResult={(run) => void copyRunResult(run)} onCopyLink={(from, to) => void copyText(challengeUrl(from, to), "Pair link copied.")} onRace={(from, to, rules) => void newRace(from, to, rules)} />}
    {page === "race" && phase !== "running" && <RacePage race={raceKey ? raceData : null} offset={raceOffset} decimals={settings.timerDecimals} busy={raceBusy} error={raceError}
      onJoin={() => void raceAction(() => joinRace({ code: raceKey }))}
      onLeave={() => void raceAction(async () => { await leaveRace({ code: raceKey }); setRaceCode(null); go({ page: "play" }); })}
      onStart={() => void raceAction(() => startRace({ code: raceKey }))}
      onCopyLink={() => void copyText(new URL(pathFor({ page: "race", code: raceKey }), location.origin).href, "Race link copied.")}
      onPlayAgain={raceData ? () => void newRace(raceData.from, raceData.to, raceData.rules as Rules) : undefined} />}
    {page === "leaderboards" && phase !== "running" && <LeaderboardsPage initialRules={settings.rules} date={route.date} runs={runs} decimals={settings.timerDecimals} onPlayDaily={playDaily} />}
    {page === "missing" && phase !== "running" && <NotFoundPage crumbs={[["play", { page: "play" }], ["not found", { page: "play" }]]} title="not found" meta={<>There's nothing at <code>{location.pathname}</code>.</>} />}
    {page === "about" && phase !== "running" && <AboutPage />}
    {page === "profile" && phase !== "running" && <AccountPage rules={settings.rules} signedIn={auth.isSignedIn} name={auth.displayName} stats={stats} runs={runs} legacyRuns={legacyRuns} decimals={settings.timerDecimals} />}
    {!zen && phase !== "running" && <footer class="footer"><a href="https://en.wikipedia.org" target="_blank" rel="noreferrer">articles from Wikipedia</a><span>inspired by <a href="https://monkeytype.com" target="_blank" rel="noreferrer">MonkeyType</a></span><Link to={{ page: "settings" }}>{activeThemeName} theme</Link></footer>}
  </div></BoardBadgeContext.Provider>;
}

function runBar(settings: Settings, pair: { from: string; to: string }, steps: Step[], desc: { from: string; to: string }, elapsed: number, sections: { id: string; text: string; level: number }[], contentsOpen: boolean, setContentsOpen: (open: boolean) => void, quit: (outcome: Outcome) => void) {
  return <header class={`run-bar ${settings.hudPosition === "bottom" ? "run-bar-bottom" : ""}`}>
    <div class="run-info">{settings.target && <span class="run-target">to <strong>{pair.to}</strong></span>}{settings.target && settings.targetHint && desc.to && <span class="target-hint">{desc.to}</span>}</div>
    {settings.trail && <ol class="run-trail" aria-label="Route">{steps.map((step, index) => <li class={index === steps.length - 1 ? "trail-current" : ""}>{index > 0 && <ArrowRightIcon class="trail-arrow" />}{step.title}</li>)}</ol>}
    {settings.clickCount && <span class="run-count">{steps.length - 1}<span> {steps.length === 2 ? "click" : "clicks"}</span></span>}
    {settings.timer && <span class="run-clock" role="timer">{formatTime(elapsed, settings.timerDecimals)}</span>}
    {settings.contents && sections.length > 0 && <button class="contents-toggle" aria-expanded={contentsOpen} onClick={() => setContentsOpen(!contentsOpen)}>contents</button>}
    <button class="run-quit" onClick={() => quit("quit")} aria-label="quit run">quit</button>
  </header>;
}
