"use client";

import { Info, Palette, Play, Settings, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { startAccount, useSession } from "@/lib/account";
import { useGame } from "@/lib/game";
import { setMode, useMode } from "@/lib/mode";
import { applySettings, describeRules, poolLabel, useSettings } from "@/lib/settings";

const WIKIPEDIA_STYLES =
  "https://en.wikipedia.org/w/load.php?lang=en&modules=mediawiki.skinning.content|mediawiki.skinning.interface|mediawiki.page.gallery.styles|ext.cite.styles|ext.math.styles|ext.pygments|site.styles&only=styles&skin=vector";

function Logo() {
  return (
    <svg viewBox="0 0 40 24" className="h-6 w-10" fill="none" aria-hidden>
      <path d="M6 18C10 4 18 4 20 12s10 8 14-6" stroke="var(--main)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="6" cy="18" r="4.5" fill="var(--sub)" />
      <circle cx="34" cy="6" r="4.5" fill="var(--main)" />
    </svg>
  );
}

const NAV = [
  { href: "/", label: "play", icon: Play },
  { href: "/settings", label: "settings", icon: Settings },
  { href: "/about", label: "about", icon: Info },
];

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { phase, notice } = useGame();
  const { account } = useSession();
  const settings = useSettings();
  const running = path === "/" && phase === "running";
  const wikipedia = useRef<HTMLStyleElement>(null);
  const rules = describeRules(settings);
  const zen = useMode() === "zen";
  // Zen owns the whole screen: no header, no footer.
  const bare = running || (path === "/" && zen);

  useEffect(() => {
    applySettings();
    startAccount();
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const repaint = () => applySettings();
    scheme.addEventListener("change", repaint);
    return () => scheme.removeEventListener("change", repaint);
  }, []);

  // Wikipedia's styles restyle every link and heading, so they are only on
  // during a run. They download early, ready for the first article.
  useEffect(() => {
    if (wikipedia.current?.sheet) wikipedia.current.sheet.disabled = !running;
  }, [running]);

  const toast = notice && (
    <div
      role="status"
      className="appear fixed top-16 left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg bg-text px-4 py-2 text-center text-sm text-bg"
    >
      {notice}
    </div>
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 sm:px-8">
      <style ref={wikipedia}>{`@import url("${WIKIPEDIA_STYLES}") layer(wikipedia);`}</style>
      {!bare && <header className="flex items-center gap-1 pt-5 pb-4 sm:gap-2 sm:pt-7">
        <Link href="/" className="mr-1 flex min-h-11 items-center gap-2.5 rounded-lg sm:mr-4" aria-label="wikisprint, home">
          <Logo />
          <span className="hidden text-2xl tracking-tight min-[480px]:inline">wikisprint</span>
        </Link>
        <nav className="flex flex-1 items-center" aria-label="Main">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="text-btn min-w-11"
              aria-label={label}
              title={label}
              aria-current={path === href ? "page" : undefined}
            >
              <Icon className="size-[1.15em]" aria-hidden />
            </Link>
          ))}
          <Link
            href="/settings#game"
            className="text-btn mx-1 hidden max-w-56 min-w-0 text-sm min-[480px]:inline-flex"
            aria-label={`random pair rules: ${rules.join(", ")}. change in settings`}
            title={`${rules.join("  ·  ")}  ·  change in settings`}
          >
            <span className="truncate">{poolLabel(settings)}</span>
          </Link>
          <button
            type="button"
            className={zen ? "text-btn px-2 text-main" : "text-btn px-2"}
            aria-pressed={zen}
            title="zen: one random pair at a time, for this session"
            onClick={() => setMode(zen ? "sprint" : "zen")}
          >
            zen
          </button>
          <Link
            href="/profile"
            className="text-btn ml-auto min-w-11"
            aria-current={path === "/profile" ? "page" : undefined}
            aria-label="profile"
            title="profile"
          >
            <User className="size-[1.15em]" aria-hidden />
            {account && <span className="max-w-32 truncate text-sm">{account.name || "profile"}</span>}
          </Link>
        </nav>
      </header>}

      <main className="flex flex-1 flex-col">{children}</main>

      {!bare && <footer className="flex items-center justify-between gap-4 pt-8 pb-4 text-sm text-sub">
        <a className="text-btn -ml-2" href="https://en.wikipedia.org">
          articles from wikipedia
        </a>
        <Link className="text-btn -mr-2" href="/settings#appearance">
          <Palette className="size-[1em]" aria-hidden />
          {settings.followSystem ? "system theme" : settings.theme}
        </Link>
      </footer>}
      {toast}
    </div>
  );
}
