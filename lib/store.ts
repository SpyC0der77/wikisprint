import { useSyncExternalStore } from "react";

export interface Store<T> {
  get: () => T;
  set: (next: T) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Reads a store. `server` is what the static HTML was rendered with. */
export function useStore<T>(store: Store<T>, server: T): T {
  return useSyncExternalStore(store.subscribe, store.get, () => server);
}

const noop = () => () => {};

/** False in the static HTML and during hydration, true afterwards. */
export function useHydrated() {
  return useSyncExternalStore(noop, () => true, () => false);
}

// Storage throws in some private windows and when it is full. The app keeps
// working from memory in that case.
export function readJson<T>(key: string, fallback: T, storage: "localStorage" | "sessionStorage" = "localStorage"): T {
  if (typeof window === "undefined") return fallback;
  try {
    return (JSON.parse(window[storage].getItem(key) ?? "null") as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown, storage: "localStorage" | "sessionStorage" = "localStorage") {
  try {
    window[storage].setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
