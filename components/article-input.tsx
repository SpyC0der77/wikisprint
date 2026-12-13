"use client";

import { useEffect, useId, useRef, useState } from "react";
import { search, type Suggestion } from "@/lib/wiki";

interface ArticleInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Called when a suggestion is chosen, with its exact title. */
  onPick?: (title: string) => void;
  /** Called on Enter when no suggestion is highlighted. */
  onEnter?: () => void;
  placeholder?: string;
  className?: string;
}

/** A text input that suggests Wikipedia articles as you type. */
export function ArticleInput({ label, value, onChange, onPick, onEnter, placeholder, className }: ArticleInputProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [found, setFound] = useState<Suggestion[]>([]);
  const [highlighted, setHighlighted] = useState(-1);
  const open = typed !== null && found.length > 0;

  useEffect(() => {
    if (!typed?.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      search(typed, controller.signal).then(
        (results) => {
          setFound(results);
          setHighlighted(-1);
        },
        () => {}, // Typing a full title still works without suggestions.
      );
    }, 90);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [typed]);

  function close() {
    setTyped(null);
    setFound([]);
    setHighlighted(-1);
  }

  function choose(title: string) {
    onChange(title);
    onPick?.(title);
    close();
  }

  return (
    <div className="relative min-w-0 flex-1">
      <input
        ref={input}
        className={className}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={highlighted >= 0 ? `${id}-${highlighted}` : undefined}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="go"
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setTyped(event.target.value);
          if (!event.target.value.trim()) setFound([]);
        }}
        onBlur={close}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (open && highlighted >= 0) choose(found[highlighted].title);
            else {
              close();
              onEnter?.();
            }
          } else if (event.key === "Escape" && typed !== null) {
            event.preventDefault();
            close();
          } else if (open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setHighlighted((current) => (current + step + found.length + (current < 0 && step < 0 ? 1 : 0)) % found.length);
          }
        }}
      />
      <ul
        id={id}
        role="listbox"
        aria-label={`${label} suggestions`}
        hidden={!open}
        className="appear absolute top-full left-0 z-30 mt-2 w-full max-w-xl overflow-hidden rounded-lg bg-alt p-1 text-base shadow-xl ring-1 ring-sub/30"
      >
        {found.map((item, i) => (
          <li
            key={item.title}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === highlighted}
            className="cursor-pointer rounded-md px-3 py-2 aria-selected:bg-text aria-selected:text-bg"
            onPointerMove={() => setHighlighted(i)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(item.title)}
          >
            <div className="truncate">{item.title}</div>
            {item.description && <div className="truncate text-sm opacity-75">{item.description}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}
