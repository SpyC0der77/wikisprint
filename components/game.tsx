"use client";

import { useEffect } from "react";
import { end, gameStore, goBack, notify, open, replay, setPair, shuffle, start, useGame } from "@/lib/game";
import { getSettings } from "@/lib/settings";
import { getMode, setMode } from "@/lib/mode";
import { PairPicker } from "./pair-picker";
import { Results } from "./results";
import { RunView } from "./run-view";

const CONFIRM_MS = 2000;
let quitAskedAt = 0;

/** Leaves a run, asking for a second press first if the player wants that. */
export function quit(then: "new" | "replay" = "new", label = "again") {
  const { confirmQuit } = getSettings();
  if (confirmQuit && Date.now() - quitAskedAt > CONFIRM_MS) {
    quitAskedAt = Date.now();
    notify(then === "replay" ? `Press ${label} to restart this run.` : `Press ${label} to quit this run.`, CONFIRM_MS);
    return;
  }
  quitAskedAt = 0;
  const { pair } = gameStore.get();
  end("quit");
  if (then === "replay") {
    setPair(pair);
    void replay();
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (event.defaultPrevented) return;
  const { phase } = gameStore.get();
  const { newPairKey, find } = getSettings();
  const command = event.ctrlKey || event.metaKey;

  if (phase === "running" && !find) {
    const searching = (command && event.key.toLowerCase() === "f") || event.key === "F3" || event.key === "/" || event.key === "'";
    if (searching) {
      event.preventDefault();
      notify("Find in page is blocked in your settings.");
      return;
    }
  }
  if (command || event.altKey) return;

  const target = event.target as HTMLElement;
  const typing = target.matches("input, textarea, select");
  const pressed = event.key === "Escape" ? "esc" : event.key === "Tab" && !typing ? "tab" : null;
  if (pressed && pressed === newPairKey) {
    event.preventDefault();
    const label = event.shiftKey ? `shift + ${pressed} again` : `${pressed} again`;
    if (phase === "running") quit(event.shiftKey ? "replay" : "new", label);
    else if (event.shiftKey && phase === "done") void replay();
    else {
      target.blur();
      void shuffle();
    }
    return;
  }

  if (event.key === "Enter" && !target.closest("a, button, input, select, textarea")) {
    if (phase === "idle") void start();
    if (phase === "done") void shuffle();
    return;
  }

  // z flips between sprint and zen, anywhere outside a run.
  if (event.key.toLowerCase() === "z" && !typing && !event.shiftKey && phase !== "running") {
    event.preventDefault();
    setMode(getMode() === "zen" ? "sprint" : "zen");
  }
}

function onPopState() {
  if (gameStore.get().phase !== "running") return;
  // Stay on the page and treat it as the in-game back button.
  history.pushState(null, "", location.href);
  goBack();
}

export function Game() {
  const { phase } = useGame();

  useEffect(() => {
    // Arriving through the nav leaves its link focused, which would swallow Enter.
    (document.activeElement as HTMLElement | null)?.blur();
    void open();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  useEffect(() => {
    if (phase === "running") history.pushState(null, "", location.href);
  }, [phase]);

  if (phase === "running") return <RunView />;
  if (phase === "done") return <Results />;
  return <PairPicker />;
}
