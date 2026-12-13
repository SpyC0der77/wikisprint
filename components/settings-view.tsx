"use client";

import { Search, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { deleteRuns, useSession } from "@/lib/account";
import { notify } from "@/lib/game";
import {
  applySettings,
  cleanSettings,
  DEFAULTS,
  getSettings,
  saveSettings,
  SETTING_GROUPS,
  updateSetting,
  useSettings,
  type SettingDef,
  type SettingKey,
  type Settings,
} from "@/lib/settings";
import { playClick, playFinish } from "@/lib/sound";
import { useHydrated } from "@/lib/store";
import { isDark, THEMES, themeVars, type Theme, type ThemeName } from "@/lib/themes";
import { readTitle } from "@/lib/titles";
import { listArticles, WikiError } from "@/lib/wiki";
import { ArticleInput } from "./article-input";
import { ConfirmButton } from "./confirm-button";

const DATA_GROUP = "your data";

/** Settings are keyed at runtime here. cleanSettings guards what gets saved. */
const change = (key: SettingKey, value: unknown) => updateSetting(key, value as never);

function Choice({ def, value }: { def: SettingDef; value: unknown }) {
  if (def.control.type !== "choice") return null;
  const { options } = def.control;
  if (options.length > 10) {
    return (
      <select className="field" aria-label={def.title} value={String(value)} onChange={(event) => change(def.key, event.target.value)}>
        {options.map(([option, label]) => (
          <option key={String(option)} value={String(option)}>
            {label}
          </option>
        ))}
      </select>
    );
  }
  return (
    <div role="group" aria-label={def.title} className="flex flex-wrap gap-2">
      {options.map(([option, label]) => (
        <button
          key={String(option)}
          type="button"
          className="btn min-w-14 flex-1"
          aria-pressed={value === option}
          onClick={() => {
            change(def.key, option);
            if (def.key === "clickSound") playClick(option as Settings["clickSound"]);
            if (def.key === "finishSound" && option) playFinish(true);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Range({ def, value }: { def: SettingDef; value: number }) {
  if (def.control.type !== "range") return null;
  const { min, max, step, unit } = def.control;
  return (
    <div className="flex min-h-10 items-center gap-4">
      <input
        type="range"
        className="min-w-0 flex-1 accent-main"
        aria-label={def.title}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => change(def.key, Number(event.target.value))}
        onPointerUp={() => def.key === "volume" && playClick(getSettings().clickSound === "off" ? "click" : undefined)}
      />
      <span className="w-14 text-right tabular-nums">
        {value}
        {unit}
      </span>
    </div>
  );
}

function Fonts({ def, value }: { def: SettingDef; value: unknown }) {
  if (def.control.type !== "fonts") return null;
  return (
    <div role="group" aria-label={def.title} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {Object.entries(def.control.fonts).map(([name, family]) => (
        <button
          key={name}
          type="button"
          className="btn"
          aria-pressed={value === name}
          style={{ fontFamily: family.startsWith("--") ? `var(${family})` : family }}
          onClick={() => change(def.key, name)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function ThemeButton({ name, theme, active }: { name: string; theme: Theme; active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-left transition-transform hover:scale-[1.03] ${active ? "ring-2 ring-main ring-offset-2 ring-offset-bg" : ""}`}
      style={{ background: theme.bg, color: theme.text } as CSSProperties}
      onPointerEnter={(event) => event.pointerType === "mouse" && applySettings(theme)}
      onPointerLeave={() => applySettings()}
      onClick={() => change("theme", name)}
    >
      <span className="truncate">{name}</span>
      <span className="flex shrink-0 gap-1" aria-hidden>
        {[theme.main, themeVars(theme)["--sub"], theme.text].map((color, i) => (
          <span key={i} className="size-3 rounded-full" style={{ background: color }} />
        ))}
      </span>
    </button>
  );
}

function Themes({ settings }: { settings: Settings }) {
  const names = Object.keys(THEMES) as ThemeName[];
  const sets = [
    ["dark", names.filter((name) => isDark(THEMES[name]))],
    ["light", names.filter((name) => !isDark(THEMES[name]))],
  ] as const;
  return (
    <div className="flex flex-col gap-4">
      {sets.map(([label, set]) => (
        <div key={label} role="group" aria-label={`${label} themes`} className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
          {set.map((name) => (
            <ThemeButton key={name} name={name} theme={THEMES[name]} active={settings.theme === name} />
          ))}
          {label === "light" && <ThemeButton name="custom" theme={settings.customTheme} active={settings.theme === "custom"} />}
        </div>
      ))}
    </div>
  );
}

const COLOR_NAMES: Record<keyof Theme, string> = {
  bg: "background",
  alt: "panels",
  sub: "quiet text",
  text: "text",
  main: "accent",
  error: "errors",
};

function Colors({ value }: { value: Theme }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {(Object.keys(COLOR_NAMES) as (keyof Theme)[]).map((name) => (
        <label key={name} className="field flex cursor-pointer items-center justify-between gap-2">
          {COLOR_NAMES[name]}
          <input
            type="color"
            className="h-7 w-10 cursor-pointer rounded bg-transparent"
            value={value[name]}
            onChange={(event) => updateSetting("customTheme", { ...value, [name]: event.target.value })}
          />
        </label>
      ))}
    </div>
  );
}

function ListPicker({ value }: { value: string }) {
  const [draft, setDraft] = useState(value);
  const [status, setStatus] = useState<{ list: string; text: string; failed?: boolean } | null>(null);

  useEffect(() => {
    let current = true;
    listArticles(value).then(
      (titles) => {
        if (!current) return;
        setStatus(
          titles.length < 2
            ? { list: value, text: "That page doesn't list enough articles. Try another.", failed: true }
            : { list: value, text: `${titles.length.toLocaleString()} articles, like ${titles.slice(0, 3).join(", ")}` },
        );
      },
      (error) =>
        current &&
        setStatus({ list: value, text: error instanceof WikiError ? error.message : "Couldn't read that list.", failed: true }),
    );
    return () => {
      current = false;
    };
  }, [value]);

  const save = (title: string) => {
    if (!title.trim()) return;
    setDraft(readTitle(title));
    updateSetting("list", readTitle(title));
  };

  return (
    <div>
      <div className="flex gap-2">
        <ArticleInput label="List article" className="field" value={draft} onChange={setDraft} onPick={save} onEnter={() => save(draft)} />
        <button type="button" className="btn" onClick={() => save(draft)}>
          use
        </button>
      </div>
      <p role="status" className={`mt-2 text-sm ${status?.failed ? "text-error" : "text-sub"}`}>
        {status?.list === value ? status.text : "reading the list"}
      </p>
    </div>
  );
}

function Banned({ value }: { value: string[] }) {
  const [draft, setDraft] = useState("");
  const add = (title: string) => {
    const name = readTitle(title);
    setDraft("");
    if (name && !value.includes(name)) updateSetting("banned", [...value, name]);
  };
  return (
    <div>
      <div className="flex gap-2">
        <ArticleInput label="Ban an article" placeholder="article to ban" className="field" value={draft} onChange={setDraft} onPick={add} onEnter={() => add(draft)} />
        <button type="button" className="btn" onClick={() => add(draft)}>
          ban
        </button>
      </div>
      {value.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {value.map((title) => (
            <li key={title}>
              <button
                type="button"
                className="btn text-sm"
                aria-label={`Remove ${title}`}
                onClick={() => updateSetting("banned", value.filter((other) => other !== title))}
              >
                {title}
                <X className="size-[1em]" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ControlFor({ def, settings }: { def: SettingDef; settings: Settings }) {
  const value = settings[def.key];
  switch (def.control.type) {
    case "choice":
      return <Choice def={def} value={value} />;
    case "range":
      return <Range def={def} value={value as number} />;
    case "fonts":
      return <Fonts def={def} value={value} />;
    case "theme":
      return <Themes settings={settings} />;
    case "colors":
      return <Colors value={settings.customTheme} />;
    case "article":
      return <ListPicker value={settings.list} />;
    case "articles":
      return <Banned value={settings.banned} />;
  }
}

const FULL_WIDTH = new Set(["theme", "fonts"]);

function Row({ title, desc, full, children }: { title: string; desc?: string; full?: boolean; children: React.ReactNode }) {
  return (
    <div className={`grid gap-x-10 gap-y-3 ${full ? "" : "items-center md:grid-cols-2"}`}>
      <div>
        <h3 className="text-sub">{title}</h3>
        {desc && <p className="mt-1 max-w-prose text-sm">{desc}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function exportSettings() {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(getSettings(), null, 2)], { type: "application/json" }));
  link.download = "wikisprint-settings.json";
  link.click();
  URL.revokeObjectURL(link.href);
}

function Data({ matches }: { matches: (title: string, desc?: string) => boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const { account } = useSession();

  async function importSettings(chosen: File | undefined) {
    if (!chosen) return;
    try {
      const data: unknown = JSON.parse(await chosen.text());
      if (typeof data !== "object" || data === null || !Object.keys(data).some((key) => key in DEFAULTS)) throw new Error();
      saveSettings(cleanSettings(data));
      notify("Settings imported.");
    } catch {
      notify("That file isn't a wikisprint settings export.");
    }
  }

  return (
    <>
      {matches("import and export settings") && (
        <Row title="import and export" desc="Move your settings to another browser, or share them.">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn" onClick={() => file.current?.click()}>
              import
            </button>
            <button type="button" className="btn" onClick={exportSettings}>
              export
            </button>
          </div>
          <input
            ref={file}
            type="file"
            accept="application/json"
            hidden
            onChange={(event) => {
              void importSettings(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </Row>
      )}
      {matches("reset settings") && (
        <Row title="reset settings" desc="Puts everything on this page back to how it came. Your runs stay.">
          <ConfirmButton
            confirm="press again to reset"
            onConfirm={() => {
              saveSettings(DEFAULTS);
              notify("Settings reset.");
            }}
          >
            reset settings
          </ConfirmButton>
        </Row>
      )}
      {matches("delete runs history") && (
        <Row title="delete runs" desc={`Erases your whole history${account ? ", on your account too" : ""}. There is no undo.`}>
          <ConfirmButton
            confirm="press again to delete every run"
            onConfirm={() => void deleteRuns().then((error) => notify(error ?? "All runs deleted."))}
          >
            delete all runs
          </ConfirmButton>
        </Row>
      )}
    </>
  );
}

export function SettingsView() {
  const settings = useSettings();
  const hydrated = useHydrated();
  const [filter, setFilter] = useState("");
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...texts: (string | undefined)[]) => {
    const text = texts.join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  };

  const groups = SETTING_GROUPS.map((group) => ({
    ...group,
    settings: group.settings.filter(
      (def) =>
        (!def.when || def.when(settings)) &&
        matches(
          group.name,
          def.title,
          def.desc,
          def.control.type === "choice" ? def.control.options.map(([, label]) => label).join(" ") : "",
        ),
    ),
  })).filter((group) => group.settings.length > 0);
  const showData = matches(DATA_GROUP) || matches("import and export settings") || matches("reset settings") || matches("delete runs history");

  return (
    // Saved settings aren't known until the page is live, so nothing is shown as selected before then.
    <div className={`flex flex-col gap-10 pt-4 ${hydrated ? "" : "invisible"}`}>
      <h1 className="sr-only">settings</h1>
      <div className="flex flex-col gap-3">
        <label className="field flex items-center gap-3">
          <Search className="size-[1.1em] shrink-0 text-sub" aria-hidden />
          <input
            className="min-h-8 min-w-0 flex-1 bg-transparent outline-none"
            type="search"
            aria-label="Search settings"
            placeholder="search settings"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </label>
        <nav aria-label="Setting groups" className="flex flex-wrap justify-center gap-x-2">
          {[...SETTING_GROUPS.map((group) => group.name), DATA_GROUP].map((name) => (
            <a key={name} className="text-btn text-sm" href={`#${name.replace(/ /g, "-")}`} onClick={() => setFilter("")}>
              {name}
            </a>
          ))}
        </nav>
      </div>

      {groups.map((group) => (
        <section key={group.name} id={group.name.replace(/ /g, "-")} className="flex scroll-mt-6 flex-col gap-8">
          <h2 className="text-2xl text-main">{group.name}</h2>
          {group.settings.map((def) => (
            <Row key={def.key} title={def.title} desc={def.desc} full={FULL_WIDTH.has(def.control.type)}>
              <ControlFor def={def} settings={settings} />
            </Row>
          ))}
        </section>
      ))}

      {showData && (
        <section id={DATA_GROUP.replace(/ /g, "-")} className="flex scroll-mt-6 flex-col gap-8">
          <h2 className="text-2xl text-main">{DATA_GROUP}</h2>
          <Data matches={(title) => matches(DATA_GROUP) || matches(title)} />
        </section>
      )}
      {groups.length === 0 && !showData && <p className="text-center text-sub">No setting matches &quot;{filter}&quot;.</p>}
    </div>
  );
}
