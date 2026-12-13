import { createStore, readJson, useStore, writeJson } from "./store";
import { ARTICLE_FONTS, BOOT_KEY, DEFAULTS, look, UI_FONTS, type Settings } from "./look";
import { isDark, THEMES, type Theme, type ThemeName } from "./themes";

export { DEFAULTS, type Settings };

export type SettingKey = keyof Settings;

type Option = [value: string | number | boolean, label: string];

export type Control =
  | { type: "choice"; options: Option[] }
  | { type: "range"; min: number; max: number; step: number; unit: string }
  | { type: "fonts"; fonts: Record<string, string> }
  | { type: "theme" }
  | { type: "article" }
  | { type: "articles" }
  | { type: "colors" };

export interface SettingDef {
  key: SettingKey;
  title: string;
  desc: string;
  control: Control;
  /** Hides the row when it would have no effect. */
  when?: (settings: Settings) => boolean;
}

const onOff: Control = { type: "choice", options: [[false, "off"], [true, "on"]] };
const showHide: Control = { type: "choice", options: [[true, "show"], [false, "hide"]] };
const themeChoice: Control = { type: "choice", options: Object.keys(THEMES).map((name) => [name, name]) };

export const SETTING_GROUPS: { name: string; settings: SettingDef[] }[] = [
  {
    name: "game",
    settings: [
      {
        key: "defaultMode",
        title: "default mode",
        desc: "The mode the play page opens in. Zen deals you a pair, you skip it or go, and the next one is up the moment you finish. Switch to zen on the play page itself for a session, without changing this.",
        control: { type: "choice", options: [["sprint", "sprint"], ["zen", "zen"]] },
      },
      {
        key: "newPairKey",
        title: "new pair key",
        desc: "One key for a fresh pair, from anywhere. Add shift to replay the same pair. During a run it quits.",
        control: { type: "choice", options: [["off", "off"], ["esc", "esc"], ["tab", "tab"]] },
      },
      {
        key: "confirmQuit",
        title: "confirm quit",
        desc: "Press the key twice to leave a run, so a stray tap can't end it.",
        control: onOff,
        when: (s) => s.newPairKey !== "off",
      },
      {
        key: "back",
        title: "going back",
        desc: "Lets the browser's back button return to the previous article. It costs a click, like any other move.",
        control: { type: "choice", options: [[true, "allowed"], [false, "blocked"]] },
      },
      {
        key: "find",
        title: "find in page",
        desc: "Plenty of speedrunners play without ctrl+f. Block it here if you want to hold yourself to that.",
        control: { type: "choice", options: [[true, "allowed"], [false, "blocked"]] },
      },
      {
        key: "timeLimit",
        title: "time limit",
        desc: "Fail the run when the clock reaches this.",
        control: { type: "choice", options: [[0, "off"], [60, "1m"], [120, "2m"], [180, "3m"], [300, "5m"], [600, "10m"]] },
      },
      {
        key: "clickLimit",
        title: "click limit",
        desc: "Fail the run if you haven't arrived after this many clicks.",
        control: { type: "choice", options: [[0, "off"], [4, "4"], [6, "6"], [8, "8"], [10, "10"], [15, "15"]] },
      },
      {
        key: "banned",
        title: "banned articles",
        desc: "Links to these are dead during runs. United States is the classic pick.",
        control: { type: "articles" },
      },
    ],
  },
  {
    name: "random pairs",
    settings: [
      {
        key: "pool",
        title: "draw from",
        desc: "Popular is about 1,000 well-known articles. Wide is about 10,000. Anything is all of Wikipedia, stubs included. List uses the articles on a Wikipedia list page.",
        control: { type: "choice", options: [["popular", "popular"], ["wide", "wide"], ["anything", "anything"], ["list", "list"]] },
      },
      {
        key: "list",
        title: "list article",
        desc: "Any list on Wikipedia works, like List of sovereign states or List of chemical elements.",
        control: { type: "article" },
        when: (s) => s.pool === "list",
      },
      {
        key: "listFor",
        title: "use the list for",
        desc: "The other end comes from the popular articles.",
        control: { type: "choice", options: [["both", "both ends"], ["start", "start only"], ["target", "target only"]] },
        when: (s) => s.pool === "list",
      },
      {
        key: "avoidDirect",
        title: "skip one-click pairs",
        desc: "Never deals a pair where the first article already links to the target.",
        control: onOff,
      },
    ],
  },
  {
    name: "speed",
    settings: [
      {
        key: "prefetchLinks",
        title: "load ahead",
        desc: "How many of an article's first links to download before you click them. Articles are about 100 to 300 kB each, so turn this down on mobile data.",
        control: { type: "choice", options: [[0, "off"], [10, "10"], [20, "20"], [40, "40"]] },
      },
      {
        key: "prefetchVisible",
        title: "load links as they scroll in",
        desc: "Downloads whatever links you are currently looking at.",
        control: onOff,
      },
      {
        key: "prefetchHover",
        title: "load on hover",
        desc: "Downloads a link when your cursor touches it.",
        control: onOff,
      },
    ],
  },
  {
    name: "during a run",
    settings: [
      {
        key: "hudPosition",
        title: "bar position",
        desc: "Where the target, clock and click count sit.",
        control: { type: "choice", options: [["top", "top"], ["bottom", "bottom"]] },
      },
      { key: "timer", title: "live clock", desc: "Show the time while you run. It is always recorded.", control: showHide },
      {
        key: "timerDecimals",
        title: "clock decimals",
        desc: "Also used for results.",
        control: { type: "choice", options: [[0, "0"], [1, "0.0"], [2, "0.00"]] },
      },
      { key: "clickCount", title: "live click count", desc: "Show how many links you have followed.", control: showHide },
      { key: "target", title: "target name", desc: "Hide it to play from memory.", control: showHide },
      {
        key: "targetHint",
        title: "target description",
        desc: "Wikipedia's one-line description, next to the target name.",
        control: showHide,
        when: (s) => s.target,
      },
      { key: "trail", title: "trail", desc: "The articles you have been through, in order.", control: showHide },
      { key: "contents", title: "table of contents", desc: "Jump to a section. A sidebar on wide screens, a button on small ones.", control: showHide },
      {
        key: "highlightTarget",
        title: "highlight the target",
        desc: "Marks any link that goes straight to the target. It's a big assist.",
        control: onOff,
      },
    ],
  },
  {
    name: "articles",
    settings: [
      {
        key: "articleColors",
        title: "article colors",
        desc: "Match your theme, or use Wikipedia's own light or dark colors.",
        control: { type: "choice", options: [["theme", "match theme"], ["light", "wikipedia light"], ["dark", "wikipedia dark"]] },
      },
      { key: "articleFont", title: "article font", desc: "Wikipedia uses your system's sans-serif.", control: { type: "fonts", fonts: ARTICLE_FONTS } },
      { key: "articleSize", title: "article text size", desc: "", control: { type: "range", min: 12, max: 24, step: 1, unit: "px" } },
      { key: "articleLine", title: "line height", desc: "", control: { type: "range", min: 1.2, max: 2, step: 0.1, unit: "" } },
      {
        key: "articleWidth",
        title: "article width",
        desc: "",
        control: { type: "choice", options: [[720, "narrow"], [960, "normal"], [1280, "wide"], [9999, "full"]] },
      },
      {
        key: "underline",
        title: "link underlines",
        desc: "",
        control: { type: "choice", options: [["off", "off"], ["hover", "on hover"], ["always", "always"]] },
      },
      {
        key: "images",
        title: "images",
        desc: "Blurred images clear up when you hover them.",
        control: { type: "choice", options: [["show", "show"], ["blur", "blur"], ["hide", "hide"]] },
      },
      { key: "infobox", title: "infoboxes", desc: "The fact box at the top of most articles. Full of useful links.", control: showHide },
      { key: "navboxes", title: "navigation boxes", desc: "The big link tables at the bottom. Also full of useful links.", control: showHide },
      { key: "references", title: "references", desc: "Footnote markers and the reference list.", control: showHide },
    ],
  },
  {
    name: "appearance",
    settings: [
      {
        key: "followSystem",
        title: "follow system theme",
        desc: "Switch between a light and a dark theme when your device does.",
        control: onOff,
      },
      { key: "lightTheme", title: "light theme", desc: "", control: themeChoice, when: (s) => s.followSystem },
      { key: "darkTheme", title: "dark theme", desc: "", control: themeChoice, when: (s) => s.followSystem },
      {
        key: "randomTheme",
        title: "random theme",
        desc: "A new theme for every run.",
        control: { type: "choice", options: [["off", "off"], ["any", "any"], ["light", "light"], ["dark", "dark"]] },
      },
      { key: "theme", title: "theme", desc: "", control: { type: "theme" }, when: (s) => !s.followSystem },
      {
        key: "customTheme",
        title: "custom theme",
        desc: "Pick your own colors. Quiet text is adjusted if it would be too faint to read.",
        control: { type: "colors" },
        when: (s) => !s.followSystem && s.theme === "custom",
      },
      { key: "font", title: "font", desc: "", control: { type: "fonts", fonts: UI_FONTS } },
      { key: "fontSize", title: "interface size", desc: "", control: { type: "range", min: 12, max: 22, step: 1, unit: "px" } },
      { key: "motion", title: "animations", desc: "", control: onOff },
      { key: "keyHints", title: "key hints", desc: "The keyboard shortcuts at the bottom of the page.", control: showHide },
      { key: "descriptions", title: "article descriptions", desc: "A one-line description under each article on the main page.", control: showHide },
    ],
  },
  {
    name: "sound",
    settings: [
      {
        key: "clickSound",
        title: "click sound",
        desc: "Plays when you follow a link.",
        control: {
          type: "choice",
          options: [["off", "off"], ["click", "click"], ["tick", "tick"], ["pop", "pop"], ["typewriter", "typewriter"]],
        },
      },
      { key: "finishSound", title: "finish sound", desc: "Plays when you reach the target.", control: onOff },
      {
        key: "volume",
        title: "volume",
        desc: "",
        control: { type: "range", min: 5, max: 100, step: 5, unit: "%" },
        when: (s) => s.clickSound !== "off" || s.finishSound,
      },
    ],
  },
  {
    name: "results",
    settings: [
      {
        key: "optimalRoute",
        title: "six degrees of wikipedia",
        desc: "Adds a button to your results that looks up the shortest possible route. It asks sixdegreesofwikipedia.com, and only when you press it.",
        control: onOff,
      },
    ],
  },
];

const DEFS = new Map(SETTING_GROUPS.flatMap((group) => group.settings).map((def) => [def.key, def]));
const HEX = /^#[0-9a-f]{6}$/i;

function isValid(key: SettingKey, value: unknown): boolean {
  const control = DEFS.get(key)?.control;
  switch (control?.type) {
    case "choice":
      return control.options.some(([option]) => option === value);
    case "range":
      return typeof value === "number" && value >= control.min && value <= control.max;
    case "fonts":
      return typeof value === "string" && Object.hasOwn(control.fonts, value);
    case "theme":
      return typeof value === "string" && (value === "custom" || Object.hasOwn(THEMES, value));
    case "article":
      return typeof value === "string" && value.length > 0 && value.length < 256;
    case "articles":
      return Array.isArray(value) && value.every((title) => typeof title === "string");
    case "colors":
      return (
        typeof value === "object" &&
        value !== null &&
        Object.keys(THEMES.lamplight).every((name) => HEX.test((value as Record<string, string>)[name]))
      );
    default:
      return false;
  }
}

/** The random pool, in the words the rest of the app uses for it. */
export function poolLabel(settings: Settings) {
  const pools = {
    popular: "popular articles",
    wide: "10,000 articles",
    anything: "all of wikipedia",
    list: settings.list,
  };
  return pools[settings.pool];
}

/** Everything about the run that differs from the defaults, in a few words. */
export function describeRules(settings: Settings) {
  return [
    poolLabel(settings),
    settings.timeLimit > 0 && `${settings.timeLimit / 60}m limit`,
    settings.clickLimit > 0 && `${settings.clickLimit} click limit`,
    !settings.find && "no ctrl+f",
    !settings.back && "no going back",
    settings.banned.length > 0 && `${settings.banned.length} banned`,
  ].filter(Boolean) as string[];
}

/** Keeps the known, valid parts of saved or imported settings. */
export function cleanSettings(input: unknown): Settings {
  const source = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const entries = (Object.keys(DEFAULTS) as SettingKey[]).map((key) => [
    key,
    isValid(key, source[key]) ? source[key] : DEFAULTS[key],
  ]);
  return Object.fromEntries(entries) as Settings;
}

const KEY = "wikisprint.settings";

export const settingsStore = createStore<Settings>(
  typeof window === "undefined" ? DEFAULTS : cleanSettings(readJson(KEY, {})),
);

export const getSettings = settingsStore.get;
export const useSettings = () => useStore(settingsStore, DEFAULTS);

let runTheme: ThemeName | null = null;

/** Replaces every setting, saves them and repaints. */
export function saveSettings(next: Settings) {
  settingsStore.set(next);
  writeJson(KEY, next);
  runTheme = null;
  applySettings();
}

export function updateSetting<K extends SettingKey>(key: K, value: Settings[K]) {
  saveSettings({ ...getSettings(), [key]: value });
}

export function rollRandomTheme() {
  const { randomTheme } = getSettings();
  if (randomTheme === "off") return;
  const names = (Object.keys(THEMES) as ThemeName[]).filter(
    (name) => name !== runTheme && (randomTheme === "any" || isDark(THEMES[name]) === (randomTheme === "dark")),
  );
  runTheme = names[Math.floor(Math.random() * names.length)];
  applySettings();
}

function themeFor(settings: Settings, dark: boolean): Theme {
  if (runTheme) return THEMES[runTheme];
  if (settings.followSystem) return THEMES[dark ? settings.darkTheme : settings.lightTheme];
  return settings.theme === "custom" ? settings.customTheme : THEMES[settings.theme];
}

const prefersDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

/** Writes the look to <html>. Pass a theme to preview it without saving. */
export function applySettings(preview?: Theme) {
  const settings = getSettings();
  const { vars, data } = look(settings, preview ?? themeFor(settings, prefersDark()));
  const root = document.documentElement;
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  Object.assign(root.dataset, data);
  if (!preview && !runTheme) {
    writeJson(BOOT_KEY, {
      dark: look(settings, themeFor(settings, true)),
      light: look(settings, themeFor(settings, false)),
    });
  }
}
