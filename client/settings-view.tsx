import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { THEMES } from "../shared/themes";
import { ARTICLE_FONTS, DEFAULTS, SETTING_GROUPS, descOf, UI_FONTS, type SettingDef, type Settings, cleanSettings } from "./settings-data";

type Props = { settings: Settings; onChange: (key: keyof Settings, value: unknown) => void; onReplaceSettings: (settings: Settings) => void; onClearRuns: () => void };
const DARK_THEMES = new Set(["lamplight", "visited link", "serika dark", "nord", "dracula", "gruvbox dark", "catppuccin mocha", "rose pine", "tokyo night", "one dark", "everforest", "solarized dark", "kanagawa", "terminal", "blackout", "botanical", "ultraviolet", "lagoon", "ember", "blueprint"]);
const COLOR_FIELDS: [keyof typeof THEMES.lamplight, string][] = [["bg", "background"], ["alt", "panels"], ["sub", "quiet text"], ["text", "text"], ["main", "accent"], ["error", "errors"]];

export function SettingsView({ settings, onChange, onReplaceSettings, onClearRuns }: Props) {
  const [filter, setFilter] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const groups = useMemo(() => SETTING_GROUPS.map((group) => ({
    ...group,
    settings: group.settings.filter((def) => (!def.when || def.when(settings)) && words.every((word) => `${group.name} ${def.title} ${descOf(def, settings)} ${def.kind === "shortcuts" ? "keys hotkeys enter zen replay quit" : ""} ${(def.options ?? []).map(([, label]) => label).join(" ")}`.toLowerCase().includes(word))),
  })).filter((group) => group.settings.length), [settings, filter]);
  const matchesData = words.length === 0 || words.every((word) => "your data import export reset settings delete runs history".includes(word));

  async function importFile(chosen?: File) {
    if (!chosen) return;
    try {
      const parsed: unknown = JSON.parse(await chosen.text());
      if (!parsed || typeof parsed !== "object" || !Object.keys(DEFAULTS).some((key) => key in parsed)) throw new Error();
      const imported = cleanSettings(parsed);
      onReplaceSettings(imported);
    } catch { window.alert("That file isn't a wikisprint settings export."); }
  }
  function exportFile() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = "wikisprint-settings.json"; link.click(); URL.revokeObjectURL(url);
  }

  return <main class="settings-page">
    <h1>settings</h1>
    <label class="settings-search"><span aria-hidden="true">⌕</span><input type="search" value={filter} placeholder="search settings" aria-label="Search settings" onInput={(e) => setFilter((e.currentTarget as HTMLInputElement).value)}/></label>
    <nav class="settings-nav" aria-label="Setting groups">{SETTING_GROUPS.map((group) => <a href={`#setting-${slug(group.name)}`} onClick={() => setFilter("")}>{group.name}</a>)}<a href="#setting-your-data" onClick={() => setFilter("")}>your data</a></nav>
    {groups.map((group) => <section class="settings-group" id={`setting-${slug(group.name)}`}>
      <h2>{group.name}</h2>
      {group.settings.map((def) => <SettingRow key={`${def.kind}-${def.key}`} def={def} settings={settings} onChange={onChange}/>) }
    </section>)}
    {(matchesData || groups.length === 0) && <section class="settings-group" id="setting-your-data"><h2>your data</h2>
      <div class="setting-row"><div><h3>import and export</h3><p>Move your settings to another browser, or share them.</p></div><div class="setting-control data-buttons"><button class="settings-action" onClick={() => file.current?.click()}>import</button><button class="settings-action" onClick={exportFile}>export</button><input ref={file} type="file" accept="application/json" hidden onChange={(e) => { void importFile((e.currentTarget as HTMLInputElement).files?.[0]); (e.currentTarget as HTMLInputElement).value = ""; }}/></div></div>
      <div class="setting-row"><div><h3>reset settings</h3><p>Puts every setting back to its default. Your runs stay.</p></div><div class="setting-control"><button class="settings-action" onClick={() => { if (window.confirm("Reset all settings to their defaults?")) onReplaceSettings(DEFAULTS); }}>reset settings</button></div></div>
      <div class="setting-row"><div><h3>delete runs</h3><p>Erases your whole run history. There is no undo.</p></div><div class="setting-control"><button class="settings-action destructive" onClick={() => { if (window.confirm("Delete every run? This cannot be undone.")) onClearRuns(); }}>delete all runs</button></div></div>
    </section>}
    {groups.length === 0 && !matchesData && <p class="settings-empty">No setting matches “{filter}”.</p>}
  </main>;
}

function ShortcutList({ settings }: { settings: Settings }) {
  const key = settings.newPairKey;
  const rows: [string[], string][] = [
    [["enter"], "start the pair (on the play page or a pair page), or deal the next one after a run"],
    ...(key !== "off" ? [
      [[key], "new random pair; during a run, quit" + (settings.confirmQuit ? ` (press ${key} twice)` : "")],
      [["shift", key], "replay the same pair, during or after a run"],
    ] as [string[], string][] : []),
    [["esc"], key === "esc" ? "also: on a pair page, go back to play" : "after a run, deal the next pair; on a pair page, go back to play"],
    [["z"], "switch between sprint and zen mode"],
    [["ctrl", "f"], settings.rules === "classic" ? "find in the article (casual mode only)" : "blocked in your current mode, along with ctrl+g, f3 and the browser's find bar; switch to casual to use it"],
  ];
  return <dl class="shortcut-list">{rows.map(([keys, what]) => <div><dt>{keys.map((k, i) => <>{i > 0 && <span class="shortcut-plus">+</span>}<kbd>{k}</kbd></>)}</dt><dd>{what}</dd></div>)}</dl>;
}

function slug(value: string) { return value.replace(/\s+/g, "-"); }
function SettingRow({ def, settings, onChange }: { def: SettingDef; settings: Settings; onChange: Props["onChange"] }) {
  const full = def.kind === "shortcuts" || def.kind === "theme" || (def.kind === "font" && (def.key === "font" || def.key === "articleFont")) || def.kind === "colors" || def.kind === "articles";
  return <div class={`setting-row ${full ? "setting-row-full" : ""} ${def.kind === "theme" ? "setting-row-theme" : ""}`}><div class="setting-copy"><h3>{def.title}</h3>{descOf(def, settings) && <p>{descOf(def, settings)}</p>}</div><div class="setting-control">{def.kind === "choice" ? <Choice def={def} value={settings[def.key]} onChange={onChange}/> : def.kind === "range" ? <Range def={def} value={settings[def.key] as number} onChange={onChange}/> : def.kind === "theme" ? <ThemePicker settings={settings} onChange={onChange}/> : def.kind === "font" ? <FontPicker def={def} settings={settings} onChange={onChange}/> : def.kind === "colors" ? <ColorPicker settings={settings} onChange={onChange}/> : def.kind === "article" ? <ArticleField settings={settings} onChange={onChange}/> : def.kind === "shortcuts" ? <ShortcutList settings={settings}/> : <BannedField settings={settings} onChange={onChange}/>}</div></div>;
}
function Choice({ def, value, onChange }: { def: SettingDef; value: unknown; onChange: Props["onChange"] }) {
  const choices = def.options ?? [];
  const change = (raw: string) => {
    const item = choices.find(([candidate]) => String(candidate) === raw)?.[0];
    if (item !== undefined) onChange(def.key, item);
  };
  if (choices.length > 10) return <select aria-label={def.title} value={String(value)} onChange={(e) => change((e.currentTarget as HTMLSelectElement).value)}>{choices.map(([key, label]) => <option value={String(key)}>{label}</option>)}</select>;
  return <div class="choice-list" role="group" aria-label={def.title}>{choices.map(([key, label]) => <button class="choice" aria-pressed={value === key} onClick={() => onChange(def.key, key)}>{label}</button>)}</div>;
}
function Range({ def, value, onChange }: { def: SettingDef; value: number; onChange: Props["onChange"] }) {
  return <div class="range-control"><input aria-label={def.title} type="range" min={def.min} max={def.max} step={def.step} value={value} onInput={(e) => onChange(def.key, Number((e.currentTarget as HTMLInputElement).value))}/><output>{value}{def.unit}</output></div>;
}
function ThemePicker({ settings, onChange }: { settings: Settings; onChange: Props["onChange"] }) {
  const names = Object.keys(THEMES) as (keyof typeof THEMES)[];
  const darkOnly = settings.pageAppearance === "dark";
  const list: (keyof typeof THEMES | "custom")[] = [
    ...names.filter((name) => darkOnly ? DARK_THEMES.has(name) : !DARK_THEMES.has(name)),
    "custom",
  ];
  return <div class="theme-groups"><div class="theme-grid" role="group" aria-label={darkOnly ? "dark themes and custom" : "light themes and custom"}>
    {list.map((name) => name === "custom"
      ? <button class="theme-option custom-theme-option" aria-pressed={settings.theme === "custom"} onClick={() => onChange("theme", "custom")}>custom</button>
      : <button class="theme-option" aria-pressed={settings.theme === name} style={{ background: THEMES[name].bg, color: THEMES[name].text }} onClick={() => onChange("theme", name)}><span>{name}</span><span class="theme-colors" aria-hidden="true">{[THEMES[name].main, THEMES[name].sub, THEMES[name].text].map((color) => <i style={{ background: color }}/>)}</span></button>)}
  </div></div>;
}
function FontPicker({ def, settings, onChange }: { def: SettingDef; settings: Settings; onChange: Props["onChange"] }) {
  const fonts = def.key === "articleFont" ? ARTICLE_FONTS : UI_FONTS;
  const selected = settings[def.key] as string;
  return <div class="font-grid" role="group" aria-label={def.title}>{Object.entries(fonts).map(([name, family]) => <button class="font-option" aria-pressed={selected === name} style={{ fontFamily: family }} onClick={() => onChange(def.key, name)}>{name}</button>)}</div>;
}
function ColorPicker({ settings, onChange }: { settings: Settings; onChange: Props["onChange"] }) {
  return <div class="color-grid">{COLOR_FIELDS.map(([key, label]) => <label>{label}<input type="color" value={settings.customTheme[key]} onInput={(e) => onChange("customTheme", { ...settings.customTheme, [key]: (e.currentTarget as HTMLInputElement).value })}/></label>)}</div>;
}
function ArticleField({ settings, onChange }: { settings: Settings; onChange: Props["onChange"] }) {
  return <div class="article-setting"><input aria-label="List article" value={settings.list} placeholder="Wikipedia list article" onInput={(e) => onChange("list", (e.currentTarget as HTMLInputElement).value)}/></div>;
}
type Suggestion = { title: string; description?: string; thumbnail?: string };
function BannedField({ settings, onChange }: { settings: Settings; onChange: Props["onChange"] }) {
  const [draft, setDraft] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const query = draft.trim();
    if (query.length < 2) { setSuggestions([]); return; }
    let live = true;
    const timer = window.setTimeout(async () => {
      try {
        const data = await fetch(`https://en.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(query)}&limit=8`).then((r) => r.json());
        if (!live) return;
        setSuggestions((data.pages ?? []).map((page: { title: string; description?: string; thumbnail?: { url?: string } }) => ({
          title: page.title,
          description: page.description,
          thumbnail: page.thumbnail?.url ? (page.thumbnail.url.startsWith("//") ? `https:${page.thumbnail.url}` : page.thumbnail.url) : undefined,
        })));
        setActive(-1);
      } catch { if (live) setSuggestions([]); }
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [draft]);
  const add = (picked?: string) => {
    const title = (picked ?? draft).trim();
    if (title && !settings.banned.includes(title)) onChange("banned", [...settings.banned, title]);
    setDraft(""); setSuggestions([]); setActive(-1);
  };
  const showing = open && suggestions.length > 0;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" && suggestions.length) { e.preventDefault(); setOpen(true); setActive((i) => (i + 1) % suggestions.length); }
    else if (e.key === "ArrowUp" && suggestions.length) { e.preventDefault(); setActive((i) => (i <= 0 ? suggestions.length : i) - 1); }
    else if (e.key === "Escape" && showing) { e.preventDefault(); setOpen(false); }
    else if (e.key === "Enter") { e.preventDefault(); add(showing && active >= 0 ? suggestions[active].title : undefined); }
  };
  return <div><div class="article-setting banned-search">
    <input aria-label="Ban an article" role="combobox" aria-expanded={showing} aria-controls="banned-suggestions" aria-autocomplete="list" aria-activedescendant={showing && active >= 0 ? `banned-suggestion-${active}` : undefined} value={draft} placeholder="article to ban" onInput={(e) => { setDraft((e.currentTarget as HTMLInputElement).value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}/>
    <button class="settings-action" onClick={() => add()}>ban</button>
    {showing && <ul class="banned-suggestions" id="banned-suggestions" role="listbox">{suggestions.map((item, i) => <li id={`banned-suggestion-${i}`} role="option" aria-selected={i === active} class={i === active ? "active" : ""} onMouseDown={(e) => { e.preventDefault(); add(item.title); }} onMouseEnter={() => setActive(i)}>
      <span class="banned-suggestion-text"><span class="banned-suggestion-title">{item.title}</span>{item.description && <span class="banned-suggestion-desc">{item.description}</span>}</span>
      <span class="banned-suggestion-thumb">{item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy"/>}</span>
    </li>)}</ul>}
  </div>{settings.banned.length > 0 && <ul class="banned-list">{settings.banned.map((title) => <li><button class="settings-action" aria-label={`Remove ${title}`} onClick={() => onChange("banned", settings.banned.filter((item) => item !== title))}>{title} ×</button></li>)}</ul>}</div>;
}
