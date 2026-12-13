// Sprint is the normal game. Zen can be switched on from the play page and
// lasts the session, without touching the default in settings.

import { getSettings, useSettings } from "./settings";
import { createStore, useStore } from "./store";

export type Mode = "sprint" | "zen";

/** Set once the player flips the switch on the play page. */
const override = createStore<Mode | null>(null);

export const getMode = (): Mode => override.get() ?? getSettings().defaultMode;

export const useMode = (): Mode => {
  const chosen = useStore(override, null);
  const settings = useSettings();
  return chosen ?? settings.defaultMode;
};

export function setMode(mode: Mode) {
  override.set(mode);
}
