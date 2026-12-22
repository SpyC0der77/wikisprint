// The run engine: loading a pair, stepping through links, the clock, and finishing or quitting.
import { useEffect, useRef, useState } from "preact/hooks";
import { THEMES, isDark } from "../shared/themes";
import type { Settings } from "./settings-data";
import { choose, type DailyPair, type Mode, type Outcome, type Rules, type Run, type Step } from "./model";
import { cleanTitle, clearArticlePrefetches, loadArticle, prefetchArticle, type Article } from "./wiki";
import { serverStamp } from "./clock";
import { hideLinkText, linkListHtml, playTone } from "./display";

type UseRunOptions = {
  settings: Settings;
  pair: { from: string; to: string };
  activeRules: Rules;
  mode: Mode;
  dailyPair: DailyPair | null;
  setNotice: (notice: string) => void;
  setRuns: (update: Run[] | ((prev: Run[]) => Run[])) => void;
  onOpenPlay: () => void;
  onSave: (run: Run) => void;
  onStep: (steps: Step[], next: Article) => void;
  /** Returns true when the end was handled elsewhere (a race), so zen shouldn't deal another pair. */
  onEnd: (run: Run, outcome: Outcome) => boolean;
  onNewPairAfterZen: () => void;
};

export function useRun(options: UseRunOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [article, setArticle] = useState<Article | null>(null);
  const [result, setResult] = useState<Run | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [steps, setSteps] = useState<Step[]>([]);
  const [now, setNow] = useState(Date.now());
  const [runTheme, setRunTheme] = useState<string | null>(null);
  const [loading, setLoadingState] = useState(false);
  const [activeContents, setActiveContents] = useState(false);
  const [sections, setSections] = useState<{ id: string; text: string; level: number }[]>([]);
  const runStart = useRef<{ at: number; token: string } | null>(null);
  const articleHost = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const visibleObserver = useRef<IntersectionObserver | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const startedAtRef = useRef(startedAt);
  startedAtRef.current = startedAt;
  const loadingRef = useRef(loading);
  const setLoading = (value: boolean) => { loadingRef.current = value; setLoadingState(value); };

  function start() {
    const { settings, pair, onOpenPlay } = optionsRef.current;
    if (!pair.from || !pair.to || loadingRef.current) return;
    void (async () => {
      setLoading(true);
      try {
        const first = await loadArticle(pair.from);
        const last = await loadArticle(pair.to);
        if (first.title === last.title) throw new Error("Choose two different articles.");
        if (settings.randomTheme !== "off") {
          const available = (Object.keys(THEMES) as (keyof typeof THEMES)[]).filter((name) => name !== runTheme && (settings.randomTheme === "any" || isDark(THEMES[name]) === (settings.randomTheme === "dark")));
          setRunTheme(choose(available));
        } else setRunTheme(null);
        const stamp = await serverStamp();
        runStart.current = stamp?.token ? { at: stamp.now, token: stamp.token } : null;
        const time = Date.now();
        setStartedAt(time); startedAtRef.current = time;
        const initialSteps: Step[] = [{ title: first.title, at: 0 }];
        setSteps(initialSteps); stepsRef.current = initialSteps;
        setArticle(first); setPhase("running"); phaseRef.current = "running";
        setNow(time);
        onOpenPlay();
        document.documentElement.classList.add("in-run");
      } catch (error) {
        optionsRef.current.setNotice(error instanceof Error ? error.message : "Couldn't open that article.");
      }
      setLoading(false);
    })();
  }

  async function move(title: string, back = false) {
    const { settings, pair, setNotice, onStep } = optionsRef.current;
    if (phaseRef.current !== "running" || loadingRef.current || !title) return;
    if (settings.banned.some((name) => cleanTitle(name) === cleanTitle(title))) { setNotice(`${title} is on your banned list.`); return; }
    setLoading(true);
    try {
      const requested = loadArticle(title);
      clearArticlePrefetches();
      const next = await requested;
      if (phaseRef.current !== "running") return;
      if (settings.clickSound !== "off") playTone(settings.clickSound, settings.volume);
      const started = startedAtRef.current;
      const step: Step = { title: next.title, at: Date.now() - started, ...(back ? { back: true } : cleanTitle(title) !== next.title ? { via: cleanTitle(title) } : {}) };
      const nextSteps = [...stepsRef.current, step];
      stepsRef.current = nextSteps;
      setSteps(nextSteps); setArticle(next);
      onStep(nextSteps, next);
      if (next.title === pair.to) end("finished", Date.now() - started, nextSteps);
      else if (settings.clickLimit && nextSteps.length - 1 >= settings.clickLimit) end("clicks", Date.now() - started, nextSteps);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Couldn't open that article.");
    } finally { setLoading(false); }
  }

  function end(outcome: Outcome, timeMs = Date.now() - startedAtRef.current, finalSteps = stepsRef.current, autoNext = true) {
    if (phaseRef.current !== "running") return;
    const { settings, pair, activeRules, mode, dailyPair, setNotice, setRuns, onSave, onEnd } = optionsRef.current;
    const started = startedAtRef.current;
    const run: Run = { id: crypto.randomUUID(), from: pair.from, to: pair.to, mode, startedAt: started, timeMs: Math.round(timeMs), outcome, steps: finalSteps, rules: activeRules, ...(runStart.current ? { start: runStart.current } : {}), ...(dailyPair && pair.from === dailyPair.from && pair.to === dailyPair.to ? { daily: dailyPair.date } : {}) };
    setRuns((prev) => [run, ...prev]);
    setResult(run); setPhase("done"); phaseRef.current = "done"; setArticle(null); setNotice("");
    document.documentElement.classList.remove("in-run");
    void onSave(run);
    if (outcome === "finished" && settings.finishSound) playTone("finish", settings.volume);
    if (onEnd(run, outcome)) return;
    if (mode === "zen" && autoNext) { window.setTimeout(() => optionsRef.current.onNewPairAfterZen(), 30); }
  }

  function startRaceRun(first: Article, startedAtMs: number, start: { at: number; token: string } | null) {
    runStart.current = start;
    setRunTheme(null);
    setResult(null);
    setStartedAt(startedAtMs); startedAtRef.current = startedAtMs;
    const initialSteps: Step[] = [{ title: first.title, at: 0 }];
    setSteps(initialSteps); stepsRef.current = initialSteps;
    setArticle(first); setPhase("running"); phaseRef.current = "running";
    setNow(Date.now());
    document.documentElement.classList.add("in-run");
  }

  function reset() {
    setResult(null); setPhase("idle"); phaseRef.current = "idle"; setArticle(null);
  }

  useEffect(() => {
    if (phase !== "running") return;
    const timer = window.setInterval(() => setNow(Date.now()), 80);
    const timeLimit = optionsRef.current.settings.timeLimit;
    const limit = timeLimit ? window.setTimeout(() => end("time", timeLimit * 1000), timeLimit * 1000) : undefined;
    return () => { clearInterval(timer); if (limit) clearTimeout(limit); };
  }, [phase, options.settings.timeLimit]);

  useEffect(() => {
    if (!article || !articleHost.current) return;
    const { settings, pair, activeRules } = optionsRef.current;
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
    const host = articleHost.current;
    return () => {
      visibleObserver.current?.disconnect();
      host.removeEventListener("pointerover", onHover);
      clearArticlePrefetches();
    };
  }, [article, options.pair.to]);

  const currentTime = phase === "running" ? Math.max(0, now - startedAt) : 0;
  return {
    phase, setPhase, article, setArticle, result, setResult, steps, setSteps,
    currentTime, runTheme, loading, setLoading, activeContents, setActiveContents, sections, setSections,
    articleHost, scrollRef, start, move, end, startRaceRun, reset,
  };
}
