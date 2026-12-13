// Default settings, and how settings turn into CSS. Also used on the server.

import { isDark, THEMES, themeVars, type Theme, type ThemeName } from "./themes";

export const UI_FONTS = {
  "roboto mono": "--f-roboto-mono",
  "jetbrains mono": "--f-jetbrains-mono",
  "ibm plex mono": "--f-plex-mono",
  "geist mono": "--f-geist-mono",
  "fira code": "--f-fira-code",
  "space mono": "--f-space-mono",
  lexend: "--f-lexend",
  inter: "--f-inter",
  nunito: "--f-nunito",
  atkinson: "--f-atkinson",
} as const;

export const ARTICLE_FONTS = {
  wikipedia: "sans-serif",
  ...UI_FONTS,
  "source serif": "--f-source-serif",
  georgia: "Georgia, serif",
} as const;

export const DEFAULTS = {
  defaultMode: "sprint" as "sprint" | "zen",
  newPairKey: "esc" as "off" | "esc" | "tab",
  confirmQuit: true,
  back: true,
  find: true,
  timeLimit: 0,
  clickLimit: 0,
  banned: [] as string[],

  pool: "popular" as "popular" | "wide" | "anything" | "list",
  list: "List of sovereign states",
  listFor: "both" as "both" | "start" | "target",
  avoidDirect: true,

  prefetchLinks: 20,
  prefetchVisible: true,
  prefetchHover: true,

  hudPosition: "top" as "top" | "bottom",
  timer: true,
  timerDecimals: 1,
  clickCount: true,
  target: true,
  targetHint: true,
  trail: false,
  contents: true,
  highlightTarget: false,

  articleColors: "theme" as "theme" | "light" | "dark",
  articleFont: "wikipedia" as keyof typeof ARTICLE_FONTS,
  articleSize: 16,
  articleLine: 1.6,
  articleWidth: 960,
  underline: "hover" as "off" | "hover" | "always",
  images: "show" as "show" | "blur" | "hide",
  infobox: true,
  navboxes: true,
  references: false,

  theme: "lamplight" as ThemeName | "custom",
  customTheme: { ...THEMES.lamplight } as Theme,
  followSystem: false,
  lightTheme: "newsprint" as ThemeName,
  darkTheme: "lamplight" as ThemeName,
  randomTheme: "off" as "off" | "any" | "light" | "dark",
  font: "roboto mono" as keyof typeof UI_FONTS,
  fontSize: 16,
  motion: true,
  keyHints: true,
  descriptions: true,

  clickSound: "off" as "off" | "click" | "tick" | "pop" | "typewriter",
  finishSound: false,
  volume: 50,

  optimalRoute: false,
};

export type Settings = typeof DEFAULTS;
const fontStack = (value: string) => (value.startsWith("--") ? `var(${value}), sans-serif` : value);

export function look(settings: Settings, theme: Theme) {
  const dark = isDark(theme);
  return {
    vars: {
      ...themeVars(theme),
      "--font-ui": fontStack(UI_FONTS[settings.font]),
      "--ui-size": `${settings.fontSize}px`,
      "--article-font": fontStack(ARTICLE_FONTS[settings.articleFont]),
      "--article-size": `${settings.articleSize}px`,
      "--article-line": String(settings.articleLine),
      "--article-width": settings.articleWidth > 2000 ? "100%" : `${settings.articleWidth}px`,
    } as Record<string, string>,
    data: {
      scheme: dark ? "dark" : "light",
      article: settings.articleColors,
      articleScheme: settings.articleColors === "theme" ? (dark ? "dark" : "light") : settings.articleColors,
      underline: settings.underline,
      images: settings.images,
      infobox: String(settings.infobox),
      navboxes: String(settings.navboxes),
      references: String(settings.references),
      motion: String(settings.motion),
    } as Record<string, string>,
  };
}

export const BOOT_KEY = "wikisprint.boot";

/** Runs in <head> before first paint, so a saved theme never flashes. */
export const BOOT_SCRIPT = `try{var b=JSON.parse(localStorage.getItem("${BOOT_KEY}"));if(b){var l=b[matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"],r=document.documentElement;for(var k in l.vars)r.style.setProperty(k,l.vars[k]);Object.assign(r.dataset,l.data)}}catch(e){}`;

/** The default look, rendered into the static HTML. */
export const DEFAULT_LOOK = look(DEFAULTS, THEMES[DEFAULTS.theme as ThemeName]);
