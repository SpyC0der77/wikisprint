"use client";

import { List, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { elapsed, follow, useGame } from "@/lib/game";
import { getSettings, useSettings } from "@/lib/settings";
import { formatTime } from "@/lib/stats";
import { canonical } from "@/lib/titles";
import { describe, forget, loadAhead, warm, type Article } from "@/lib/wiki";
import { quit } from "./game";

const linkUnder = (event: { target: EventTarget }) => (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");

function Clock() {
  const { timerDecimals } = useSettings();
  const text = useRef<HTMLSpanElement>(null);

  // Written straight to the page, so a tick never re-renders anything.
  useEffect(() => {
    const draw = () => {
      if (text.current) text.current.textContent = formatTime(elapsed(), timerDecimals);
    };
    draw();
    const timer = setInterval(draw, timerDecimals === 2 ? 31 : 67);
    return () => clearInterval(timer);
  }, [timerDecimals]);

  return <span ref={text} role="timer" aria-label="Time" className="text-2xl text-main tabular-nums" />;
}

function Hint({ title }: { title: string }) {
  const [hint, setHint] = useState("");
  useEffect(() => {
    let current = true;
    describe(title).then((text) => current && setHint(text), () => {});
    return () => {
      current = false;
    };
  }, [title]);
  return <span className="hidden min-w-0 truncate text-sm text-sub md:inline">{hint}</span>;
}

interface Section {
  id: string;
  text: string;
  level: number;
  element: Element;
}

function sectionsOf(article: Article): Section[] {
  return [...article.body.querySelectorAll("h2[id], h3[id]")].map((element) => ({
    id: element.id,
    text: element.textContent?.trim() ?? "",
    level: element.tagName === "H2" ? 2 : 3,
    element,
  }));
}

function Contents({ article, scroller, onJump }: { article: Article; scroller: HTMLElement | null; onJump: () => void }) {
  const [sections] = useState(() => sectionsOf(article));
  const [active, setActive] = useState("");

  useEffect(() => {
    if (!scroller) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = scroller.getBoundingClientRect().top + 100;
      setActive(sections.findLast(({ element }) => element.getBoundingClientRect().top < line)?.id ?? "");
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [scroller, sections]);

  return (
    <nav aria-label="Contents" className="flex flex-col py-5 text-sm">
      <button
        type="button"
        className={`rounded px-3 py-1 text-left hover:text-text ${active ? "text-sub" : "text-main"}`}
        onClick={() => {
          scroller?.scrollTo({ top: 0 });
          onJump();
        }}
      >
        top
      </button>
      {sections.map((section, i) => (
        <button
          key={`${section.id}-${i}`}
          type="button"
          className={`rounded py-1 pr-3 text-left hover:text-text ${section.level === 3 ? "pl-7" : "pl-3"} ${
            active === section.id ? "text-main" : "text-sub"
          }`}
          onClick={() => {
            section.element.scrollIntoView();
            onJump();
          }}
        >
          {section.text}
        </button>
      ))}
    </nav>
  );
}

export function RunView() {
  const { pair, article, loading, steps } = useGame();
  const settings = useSettings();
  const body = useRef<HTMLDivElement>(null);
  const trail = useRef<HTMLOListElement>(null);
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [contentsOpen, setContentsOpen] = useState(false);
  const { highlightTarget, banned } = settings;

  // Show the article and start loading what it links to.
  useLayoutEffect(() => {
    if (!article || !body.current || !scroller) return;
    body.current.replaceChildren(article.body);
    scroller.scrollTo({ top: 0, behavior: "instant" });
    scroller.focus({ preventScroll: true });

    const { prefetchLinks, prefetchVisible } = getSettings();
    const first = new Set(article.links.slice(0, prefetchLinks));
    loadAhead([...first]);
    if (!prefetchVisible) return;

    // Links only count as seen after a moment, so a fast scroll to the bottom
    // doesn't download everything on the way.
    const pending = new Map<Element, ReturnType<typeof setTimeout>>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          const title = (target as HTMLElement).dataset.article!;
          clearTimeout(pending.get(target));
          if (isIntersecting) pending.set(target, setTimeout(() => loadAhead([title]), 180));
          else if (pending.delete(target) && !first.has(title)) forget(title);
        }
      },
      { root: scroller },
    );
    for (const link of article.body.querySelectorAll("a[data-article]")) observer.observe(link);
    return () => {
      observer.disconnect();
      for (const timer of pending.values()) clearTimeout(timer);
    };
  }, [article, scroller]);

  useLayoutEffect(() => {
    if (!article) return;
    const off = new Set(banned.map(canonical));
    for (const link of article.body.querySelectorAll<HTMLElement>("a[data-article]")) {
      link.dataset.target = String(highlightTarget && link.dataset.article === pair.to);
      link.dataset.banned = String(off.has(link.dataset.article!));
    }
  }, [article, highlightTarget, banned, pair.to]);

  useEffect(() => {
    trail.current?.scrollTo({ left: trail.current.scrollWidth });
  }, [steps]);

  function onClick(event: MouseEvent) {
    const toggle = (event.target as HTMLElement).closest(".wiki-toggle");
    if (toggle) {
      const collapsed = toggle.closest(".mw-collapsible")!.classList.toggle("mw-collapsed");
      toggle.textContent = collapsed ? "show" : "hide";
      return;
    }
    const link = linkUnder(event);
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute("href")!;
    if (link.dataset.article) follow(link.dataset.article);
    else body.current?.querySelector(`[id="${CSS.escape(decodeURIComponent(href.slice(1)))}"]`)?.scrollIntoView();
  }

  function onPointerOver(event: PointerEvent) {
    clearTimeout(hover.current);
    const title = linkUnder(event)?.dataset.article;
    if (title && event.pointerType === "mouse" && getSettings().prefetchHover) {
      hover.current = setTimeout(() => warm(title), 50);
    }
  }

  const bar = (
    <header className="relative z-10 bg-bg">
      <div className="flex min-h-14 items-center gap-3 px-3 sm:gap-5 sm:px-5">
        <div className="flex min-w-0 flex-1 items-baseline gap-3">
          {settings.target && (
            <>
              <span className="max-w-full shrink-0 truncate text-lg" title={pair.to}>
                <span className="text-sub max-sm:sr-only">to </span>
                {pair.to}
              </span>
              {settings.targetHint && <Hint title={pair.to} />}
            </>
          )}
        </div>
        {settings.clickCount && (
          <span className="shrink-0 text-lg tabular-nums">
            {steps.length - 1}
            <span className="text-sub max-sm:sr-only"> {steps.length === 2 ? "click" : "clicks"}</span>
          </span>
        )}
        {settings.timer && <Clock />}
        {settings.contents && (
          <button
            type="button"
            className="text-btn min-w-10 xl:hidden"
            aria-label="Contents"
            aria-expanded={contentsOpen}
            onClick={() => setContentsOpen(!contentsOpen)}
          >
            <List className="size-5" aria-hidden />
          </button>
        )}
        <button type="button" className="text-btn -ml-2 min-w-10" aria-label="Quit run" title="Quit run" onClick={() => quit("new", "quit again")}>
          <X className="size-5" aria-hidden />
        </button>
      </div>
      {settings.trail && (
        <ol ref={trail} aria-label="Trail" className="flex gap-2 overflow-x-auto px-3 pb-2 text-sm whitespace-nowrap text-sub [scrollbar-width:none] sm:px-5">
          {steps.map((step, i) => (
            <li key={i} className={i === steps.length - 1 ? "text-text" : ""}>
              {i > 0 && <span className="mr-2 text-sub" aria-hidden>{step.back ? "←" : "→"}</span>}
              {step.title}
            </li>
          ))}
        </ol>
      )}
      {loading && <div className={`wait-bar ${settings.hudPosition === "top" ? "bottom-0" : "top-0"}`} aria-hidden />}
    </header>
  );

  const contents = article && settings.contents && (
    <Contents key={article.title} article={article} scroller={scroller} onJump={() => setContentsOpen(false)} />
  );

  return (
    <div className="fixed inset-0 flex flex-col">
      {settings.hudPosition === "top" && bar}
      <div className="wiki relative flex min-h-0 flex-1">
        {contents && (
          <aside
            className={`${contentsOpen ? "block" : "hidden"} absolute inset-y-0 right-0 z-10 w-72 max-w-[85vw] overflow-y-auto bg-bg px-2 shadow-2xl xl:static xl:block xl:w-60 xl:shrink-0 xl:shadow-none`}
          >
            {contents}
          </aside>
        )}
        <div
          role="region"
          aria-label="Article"
          ref={setScroller}
          tabIndex={-1}
          aria-busy={loading !== null}
          className={`min-w-0 flex-1 overflow-y-auto outline-none ${loading ? "pointer-events-none" : ""}`}
          onClick={onClick}
          onAuxClick={(event) => linkUnder(event) && event.preventDefault()}
          onPointerOver={onPointerOver}
          onPointerDown={(event) => {
            const title = linkUnder(event)?.dataset.article;
            if (title) warm(title);
          }}
        >
          {article && (
            <article className="wiki-page">
              <h1>{article.title}</h1>
              <div ref={body} className="wiki-body mw-content-ltr" lang="en" />
              <p className="mt-10 text-sm text-sub">From Wikipedia, CC BY-SA 4.0.</p>
            </article>
          )}
        </div>
      </div>
      {settings.hudPosition === "bottom" && bar}
    </div>
  );
}
