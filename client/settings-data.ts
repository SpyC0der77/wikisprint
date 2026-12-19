import { isDark, THEMES, type Theme } from "../shared/themes";

export const UI_FONTS = {
  "roboto mono": "Roboto Mono",
  "jetbrains mono": "JetBrains Mono",
  "ibm plex mono": "IBM Plex Mono",
  "geist mono": "Geist Mono",
  "fira code": "Fira Code",
  "space mono": "Space Mono",
  lexend: "Lexend",
  inter: "Inter",
  nunito: "Nunito",
  atkinson: "Atkinson Hyperlegible Next",
} as const;
export const ARTICLE_FONTS = { wikipedia: "sans-serif", ...UI_FONTS, "source serif": "'Source Serif 4', serif", georgia: "Georgia, serif" } as const;

export type Settings = {
  defaultMode: "sprint" | "zen"; rules: "classic" | "nofind" | "links"; newPairKey: "off" | "esc" | "tab"; confirmQuit: boolean; back: boolean;
  timeLimit: number; clickLimit: number; banned: string[];
  pool: "popular" | "wide" | "anything" | "list"; list: string; listFor: "both" | "start" | "target"; avoidDirect: boolean;
  prefetchLinks: number; prefetchVisible: boolean; prefetchHover: boolean;
  hudPosition: "top" | "bottom"; timer: boolean; timerDecimals: number; clickCount: boolean; target: boolean;
  targetHint: boolean; trail: boolean; contents: boolean; highlightTarget: boolean;
  articleColors: "theme" | "page" | "light" | "dark"; articleFont: keyof typeof ARTICLE_FONTS; articleSize: number; articleLine: number; articleStyleVersion: number;
  articleWidth: number; underline: "off" | "hover" | "always"; images: "show" | "blur" | "hide";
  infobox: boolean; navboxes: boolean; references: boolean;
  theme: keyof typeof THEMES | "custom"; customTheme: Theme; pageAppearance: "light" | "dark" | "system"; lightTheme: keyof typeof THEMES;
  darkTheme: keyof typeof THEMES; randomTheme: "off" | "any" | "light" | "dark"; font: keyof typeof UI_FONTS;
  fontSize: number; motion: boolean; keyHints: boolean; descriptions: boolean;
  clickSound: "off" | "click" | "tick" | "pop" | "typewriter"; finishSound: boolean; volume: number; optimalRoute: boolean;
};

export const DEFAULTS: Settings = {
  defaultMode: "sprint", rules: "nofind", newPairKey: "esc", confirmQuit: true, back: true,
  timeLimit: 0, clickLimit: 0, banned: [],
  pool: "popular", list: "List of sovereign states", listFor: "both", avoidDirect: true,
  prefetchLinks: 8, prefetchVisible: true, prefetchHover: true,
  hudPosition: "top", timer: true, timerDecimals: 1, clickCount: true, target: true,
  targetHint: true, trail: false, contents: true, highlightTarget: false,
  articleColors: "page", articleFont: "wikipedia", articleSize: 16, articleLine: 1.625, articleWidth: 912, articleStyleVersion: 4,
  underline: "hover", images: "show", infobox: true, navboxes: true, references: false,
  theme: "lamplight", customTheme: { ...THEMES.lamplight }, pageAppearance: "dark", lightTheme: "newsprint", darkTheme: "lamplight",
  randomTheme: "off", font: "roboto mono", fontSize: 16, motion: true, keyHints: true, descriptions: true,
  clickSound: "off", finishSound: false, volume: 50, optimalRoute: false,
};

export type SettingOption = [string | number | boolean, string];
export type SettingDef = { key: keyof Settings; title: string; desc: string | ((settings: Settings) => string); kind: "choice" | "range" | "theme" | "font" | "article" | "articles" | "colors" | "shortcuts"; options?: SettingOption[]; min?: number; max?: number; step?: number; unit?: string; when?: (settings: Settings) => boolean };
const choice = (key: keyof Settings, title: string, desc: SettingDef["desc"], options: SettingOption[], when?: SettingDef["when"]): SettingDef => ({ key, title, desc, kind: "choice", options, when });
const toggle = (key: keyof Settings, title: string, desc: SettingDef["desc"], when?: SettingDef["when"]) => choice(key, title, desc, [[false, "off"], [true, "on"]], when);
const range = (key: keyof Settings, title: string, min: number, max: number, step: number, unit = "") : SettingDef => ({ key, title, desc: "", kind: "range", min, max, step, unit });

export const descOf = (def: SettingDef, settings: Settings) => (typeof def.desc === "function" ? def.desc(settings) : def.desc);
export const SETTING_GROUPS: { name: string; settings: SettingDef[] }[] = [
  { name: "appearance", settings: [
    choice("pageAppearance", "page appearance", "Use a light or dark page, or follow your device setting.", [["light", "light"], ["dark", "dark"], ["system", "follow system"]]),
    { key: "theme", title: "theme", desc: "", kind: "theme", when: (s) => s.pageAppearance !== "system" },
    { key: "customTheme", title: "custom theme", desc: "Choose your own colors.", kind: "colors", when: (s) => s.pageAppearance !== "system" && s.theme === "custom" },
    choice("lightTheme", "light theme", "", Object.keys(THEMES).filter((name) => ["newsprint", "blue link", "serika light", "gruvbox light", "catppuccin latte", "rose pine dawn", "solarized light", "bone", "matcha", "sakura"].includes(name)).map((name) => [name, name]), (s) => s.pageAppearance === "system"),
    choice("darkTheme", "dark theme", "", Object.keys(THEMES).filter((name) => !["newsprint", "blue link", "serika light", "gruvbox light", "catppuccin latte", "rose pine dawn", "solarized light", "bone", "matcha", "sakura"].includes(name)).map((name) => [name, name]), (s) => s.pageAppearance === "system"),
    choice("randomTheme", "random theme", "Choose a different theme for each run.", [["off", "off"], ["any", "any"], ["light", "light"], ["dark", "dark"]]),
    { key: "font", title: "font", desc: "", kind: "font" }, range("fontSize", "interface size", 12, 22, 1, "px"),
    toggle("motion", "animations", "Respect this setting along with the system reduced motion preference."),
    choice("descriptions", "article descriptions", "Show one-line descriptions below articles on the main page.", [[true, "show"], [false, "hide"]]),
  ] },
  { name: "game", settings: [
    choice("rules", "mode", "Normal blocks find in page: the shortcuts are off, and the article hides whenever the page loses focus, so the browser's find bar has nothing to search. Casual lets you use find. Link list swaps the article for a list of every link on the page, with find blocked. Each mode has its own leaderboards.", [["classic", "casual"], ["nofind", "normal"], ["links", "link list"]]),
    choice("defaultMode", "default mode", "The mode the play page opens in. Zen deals you a pair and moves on when you finish; switch to zen on the play page for a session.", [["sprint", "sprint"], ["zen", "zen"]]),
    choice("back", "going back", "Let the browser's back button return to the previous article. It costs a click.", [[true, "allowed"], [false, "blocked"]]),
    choice("timeLimit", "time limit", "Fail the run when the clock reaches this.", [[0, "off"], [60, "1m"], [120, "2m"], [180, "3m"], [300, "5m"], [600, "10m"]]),
    choice("clickLimit", "click limit", "Fail the run if you haven't arrived after this many clicks.", [[0, "off"], [4, "4"], [6, "6"], [8, "8"], [10, "10"], [15, "15"]]),
    { key: "banned", title: "banned articles", desc: "Links to these are dead during a run. United States is the classic pick.", kind: "articles" },
  ] },
  { name: "keyboard shortcuts", settings: [
    { key: "newPairKey", title: "all shortcuts", desc: "Everything you can do from the keyboard, with your current keys.", kind: "shortcuts" },
    choice("newPairKey", "new pair key", "A key for a fresh pair anywhere. During a run it quits; add shift to replay the same pair.", [["off", "off"], ["esc", "esc"], ["tab", "tab"]]),
    toggle("confirmQuit", "confirm quit", (s) => `Press ${s.newPairKey} twice to leave a run, so a stray tap can't end it.`, (s) => s.newPairKey !== "off"),
    choice("keyHints", "key hints", "Show keyboard shortcuts at the bottom of the play page.", [[true, "show"], [false, "hide"]]),
  ] },
  { name: "random pairs", settings: [
    choice("pool", "draw from", "Popular is about 1,000 well-known articles. Wide is about 10,000. Anything includes all of Wikipedia; list uses a Wikipedia list page.", [["popular", "popular"], ["wide", "wide"], ["anything", "anything"], ["list", "list"]]),
    { key: "list", title: "list article", desc: "Any list on Wikipedia works, like List of sovereign states or List of chemical elements.", kind: "article", when: (s) => s.pool === "list" },
    choice("listFor", "use the list for", "The other end comes from the popular articles.", [["both", "both ends"], ["start", "start only"], ["target", "target only"]], (s) => s.pool === "list"),
    toggle("avoidDirect", "skip one-click pairs", "Never deal a pair where the first article already links to the target."),
  ] },
  { name: "speed", settings: [
    choice("prefetchLinks", "load ahead", "How many of an article's first links to download before you click. Turn this down on mobile data.", [[0, "off"], [4, "4"], [8, "8"], [16, "16"]]),
    toggle("prefetchVisible", "load links as they scroll in", "Download links that stay visible while you read."),
    toggle("prefetchHover", "load on hover", "Download a link when your cursor touches it."),
  ] },
  { name: "during a run", settings: [
    choice("hudPosition", "bar position", "Where the target, clock and click count sit.", [["top", "top"], ["bottom", "bottom"]]),
    choice("timer", "live clock", "Show the time while you run. It is always recorded.", [[true, "show"], [false, "hide"]]),
    choice("timerDecimals", "clock decimals", "Also used for results.", [[0, "0"], [1, "0.0"], [2, "0.00"]]),
    choice("clickCount", "live click count", "Show how many links you have followed.", [[true, "show"], [false, "hide"]]),
    choice("target", "target name", "Hide it to play from memory.", [[true, "show"], [false, "hide"]]),
    choice("targetHint", "target description", "Wikipedia's one-line target description.", [[true, "show"], [false, "hide"]], (s) => s.target),
    choice("trail", "trail", "Show articles you have passed through, in order.", [[true, "show"], [false, "hide"]]),
    choice("contents", "table of contents", "Show article sections for quick navigation.", [[true, "show"], [false, "hide"]]),
    toggle("highlightTarget", "highlight the target", "Mark any link that goes straight to the target."),
  ] },
  { name: "articles", settings: [
    choice("articleColors", "article appearance", "Follow the page appearance, match the page background, or choose a fixed article color mode.", [["theme", "follow page"], ["page", "match page background"], ["light", "light"], ["dark", "dark"]]),
    { key: "articleFont", title: "article font", desc: "Wikipedia uses a sans-serif font by default.", kind: "font" },
    range("articleSize", "article text size", 12, 24, 1, "px"), range("articleLine", "line height", 1.2, 2, .05),
    choice("articleWidth", "article width", "", [[720, "narrow"], [912, "normal"], [1280, "wide"], [9999, "full"]]),
    choice("underline", "link underlines", "", [["off", "off"], ["hover", "on hover"], ["always", "always"]]),
    choice("images", "images", "Blurred images clear up when you hover them.", [["show", "show"], ["blur", "blur"], ["hide", "hide"]]),
    choice("infobox", "infoboxes", "The fact box at the top of most articles.", [[true, "show"], [false, "hide"]]),
    choice("navboxes", "navigation boxes", "The large link tables at the bottom of articles.", [[true, "show"], [false, "hide"]]),
    choice("references", "references", "Footnote markers and the reference list.", [[true, "show"], [false, "hide"]]),
  ] },
  { name: "sound", settings: [
    choice("clickSound", "click sound", "Play when you follow a link.", [["off", "off"], ["click", "click"], ["tick", "tick"], ["pop", "pop"], ["typewriter", "typewriter"]]),
    toggle("finishSound", "finish sound", "Play when you reach the target."),
    { ...range("volume", "volume", 5, 100, 5, "%"), when: (s) => s.clickSound !== "off" || s.finishSound },
  ] },
  { name: "results", settings: [toggle("optimalRoute", "six degrees of wikipedia", "On results and in your run history, compare your route with the shortest one, see shortcuts you missed, and click any line to see its link. The lookup only runs when you ask for it.")] },
];

const ARTICLE_STYLE_VERSION = 4;

/**
 * Version 2 shipped Wikipedia's light 14px text. Version 3 follows the article appearance again
 * at Wikipedia's own 16px and line height. Version 4 narrows the default column to Wikipedia's
 * own 912px. Anyone still on the older defaults is moved over once.
 */
function cleanArticleSettings(source: Partial<Settings>) {
  const version = typeof source.articleStyleVersion === "number" ? source.articleStyleVersion : 1;
  const colors = source.articleColors;
  const articleColors = colors === "theme" || colors === "page" || colors === "light" || colors === "dark" ? colors : DEFAULTS.articleColors;
  const articleSize = typeof source.articleSize === "number" ? source.articleSize : DEFAULTS.articleSize;
  const articleLine = typeof source.articleLine === "number" ? source.articleLine : DEFAULTS.articleLine;
  const articleWidth = typeof source.articleWidth === "number" ? source.articleWidth : DEFAULTS.articleWidth;
  const oldDefaults = version < ARTICLE_STYLE_VERSION && articleColors === "theme" && source.articleFont === "wikipedia";
  return {
    articleColors,
    articleSize: oldDefaults && articleSize === 14 ? DEFAULTS.articleSize : articleSize,
    articleLine: oldDefaults && articleLine === 1.6 ? DEFAULTS.articleLine : articleLine,
    articleWidth: oldDefaults && articleWidth === 960 ? DEFAULTS.articleWidth : articleWidth,
    articleStyleVersion: ARTICLE_STYLE_VERSION,
  };
}

export function cleanSettings(value: unknown): Settings {
  const source = typeof value === "object" && value !== null ? value as Partial<Settings> & { followSystem?: boolean; find?: boolean } : {};
  // "find in page: blocked" became the no-find mode.
  const rules: Settings["rules"] = source.rules === "classic" || source.rules === "nofind" || source.rules === "links" ? source.rules : "nofind";
  const candidateTheme = source.customTheme && typeof source.customTheme === "object" ? source.customTheme as Settings["customTheme"] : DEFAULTS.customTheme;
  const customTheme = Object.fromEntries(Object.keys(DEFAULTS.customTheme).map((key) => [key, /^#[\da-f]{6}$/i.test(candidateTheme[key as keyof typeof candidateTheme]) ? candidateTheme[key as keyof typeof candidateTheme] : DEFAULTS.customTheme[key as keyof typeof DEFAULTS.customTheme]])) as unknown as Settings["customTheme"];
  const legacyTheme = source.theme === "custom" ? customTheme : source.theme && source.theme in THEMES ? THEMES[source.theme as keyof typeof THEMES] : THEMES[DEFAULTS.theme as keyof typeof THEMES];
  const rawPageAppearance = source.pageAppearance ?? (source.followSystem ? "system" : isDark(legacyTheme) ? "dark" : "light");
  const pageAppearance = rawPageAppearance === "light" || rawPageAppearance === "dark" || rawPageAppearance === "system" ? rawPageAppearance : DEFAULTS.pageAppearance;
  const { find: _find, ...rest } = source;
  return { ...DEFAULTS, ...rest, ...cleanArticleSettings(source), rules, pageAppearance, customTheme, banned: Array.isArray(source.banned) ? source.banned.filter((x): x is string => typeof x === "string").slice(0, 100) : [] };
}
