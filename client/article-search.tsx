import { useEffect, useRef, useState } from "preact/hooks";

type Suggestion = { title: string; description?: string; thumbnail?: string };
type Props = {
  value: string;
  onInput: (value: string) => void;
  onPick: (title: string) => void;
  /** Enter with no suggestion highlighted. */
  onEnter?: () => void;
  placeholder?: string;
  label: string;
  inputClass?: string;
  /** Prepended to the query unless it already starts with it, e.g. "List of ". */
  queryPrefix?: string;
};

let nextId = 0;

export function ArticleSearch({ value, onInput, onPick, onEnter, placeholder, label, inputClass, queryPrefix }: Props) {
  const id = useRef(`article-search-${nextId++}`).current;
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const typed = useRef(false);

  useEffect(() => {
    let query = value.trim();
    if (!typed.current || query.length < 2) { setSuggestions([]); return; }
    if (queryPrefix && !query.toLowerCase().startsWith(queryPrefix.trim().toLowerCase())) query = queryPrefix + query;
    let live = true;
    const timer = window.setTimeout(async () => {
      try {
        const data = await fetch(`https://en.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(query)}&limit=8`).then((r) => r.json());
        if (!live) return;
        setSuggestions((data.pages ?? []).map((page: { title: string; description?: string; thumbnail?: { url?: string } }) => ({
          title: page.title,
          description: page.description,
          thumbnail: page.thumbnail?.url?.startsWith("//") ? `https:${page.thumbnail.url}` : page.thumbnail?.url,
        })));
        setActive(-1);
      } catch { if (live) setSuggestions([]); }
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [value, queryPrefix]);

  const pick = (title: string) => { typed.current = false; setSuggestions([]); setActive(-1); onPick(title); };
  const showing = open && suggestions.length > 0;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" && suggestions.length) { e.preventDefault(); setOpen(true); setActive((i) => (i + 1) % suggestions.length); }
    else if (e.key === "ArrowUp" && suggestions.length) { e.preventDefault(); setActive((i) => (i <= 0 ? suggestions.length : i) - 1); }
    else if (e.key === "Escape" && showing) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (showing && active >= 0) pick(suggestions[active].title);
      else { typed.current = false; setSuggestions([]); onEnter?.(); }
    }
  };

  return <div class="article-search">
    <input class={inputClass} aria-label={label} placeholder={placeholder} value={value} role="combobox" aria-expanded={showing} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={showing && active >= 0 ? `${id}-${active}` : undefined}
      onInput={(e) => { typed.current = true; setOpen(true); onInput((e.currentTarget as HTMLInputElement).value); }}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}/>
    {showing && <ul class="article-search-list" id={`${id}-list`} role="listbox">{suggestions.map((item, i) => <li id={`${id}-${i}`} role="option" aria-selected={i === active} class={i === active ? "active" : ""} onMouseDown={(e) => { e.preventDefault(); pick(item.title); }} onMouseEnter={() => setActive(i)}>
      <span class="article-search-text"><span class="article-search-title">{item.title}</span>{item.description && <span class="article-search-desc">{item.description}</span>}</span>
      <span class="article-search-thumb">{item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy"/>}</span>
    </li>)}</ul>}
  </div>;
}
