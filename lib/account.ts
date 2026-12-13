// Accounts are optional. Guests never download any of the Supabase code, and
// every run is saved in the browser before it goes anywhere else.

import type { SupabaseClient } from "@supabase/supabase-js";
import { clearRuns, mergeRuns, onRunAdded, runsStore, switchOwner, type Run } from "./runs";
import { cleanSettings, getSettings, saveSettings, settingsStore } from "./settings";
import { createStore, useStore } from "./store";

export interface Account {
  id: string;
  name: string;
  email: string;
  joined: number;
}

export interface Session {
  account: Account | null;
  sync: "idle" | "syncing" | "failed";
}

const GUEST: Session = { account: null, sync: "idle" };
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const AUTH_KEY = "wikisprint.auth";
const PAGE = 1000;

export const accountsEnabled = Boolean(URL_ && KEY);

export const sessionStore = createStore<Session>(GUEST);
export const useSession = () => useStore(sessionStore, GUEST);

const patch = (changes: Partial<Session>) => sessionStore.set({ ...sessionStore.get(), ...changes });

let client: Promise<SupabaseClient> | null = null;

function connect() {
  client ??= import("@supabase/supabase-js").then(({ createClient }) => {
    const supabase = createClient(URL_!, KEY!, { auth: { storageKey: AUTH_KEY } });
    supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      const current = sessionStore.get().account;
      if (user && user.id === current?.id) {
        patch({ account: { ...current, name: user.user_metadata.name ?? "" } });
        return;
      }
      switchOwner(user?.id ?? null);
      patch({
        account: user
          ? {
              id: user.id,
              name: user.user_metadata.name ?? "",
              email: user.email ?? "",
              joined: new Date(user.created_at).getTime(),
            }
          : null,
        sync: "idle",
      });
      // Supabase holds a lock during this callback, so queries have to wait.
      if (user) setTimeout(() => void syncAll(), 0);
    });
    return supabase;
  });
  return client;
}

// --- syncing ----------------------------------------------------------------

interface Row {
  id: string;
  from_title: string;
  to_title: string;
  mode: Run["mode"];
  started_at: string;
  time_ms: number;
  outcome: Run["outcome"];
  steps: Run["steps"];
}

const toRow = (run: Run): Row => ({
  id: run.id,
  from_title: run.from,
  to_title: run.to,
  mode: run.mode,
  started_at: new Date(run.startedAt).toISOString(),
  time_ms: run.timeMs,
  outcome: run.outcome,
  steps: run.steps,
});

const fromRow = (row: Row): Run => ({
  id: row.id,
  from: row.from_title,
  to: row.to_title,
  mode: row.mode,
  startedAt: new Date(row.started_at).getTime(),
  timeMs: row.time_ms,
  outcome: row.outcome,
  steps: row.steps,
});

async function upload(runs: Run[]) {
  const supabase = await connect();
  for (let i = 0; i < runs.length; i += 500) {
    const { error } = await supabase
      .from("runs")
      .upsert(runs.slice(i, i + 500).map(toRow), { ignoreDuplicates: true });
    if (error) throw error;
  }
}

let uploaded = "";

async function uploadSettings() {
  const data = getSettings();
  const supabase = await connect();
  const { error } = await supabase.from("settings").upsert({ data });
  if (error) throw error;
  uploaded = JSON.stringify(data);
}

/** Downloads the account's runs and settings, then uploads whatever it was missing. */
export async function syncAll() {
  patch({ sync: "syncing" });
  try {
    const supabase = await connect();
    const remote: Run[] = [];
    for (let page = 0; ; page++) {
      const { data, error } = await supabase
        .from("runs")
        .select("id, from_title, to_title, mode, started_at, time_ms, outcome, steps")
        .order("started_at", { ascending: false })
        .range(page * PAGE, (page + 1) * PAGE - 1);
      if (error) throw error;
      remote.push(...(data as Row[]).map(fromRow));
      if (data.length < PAGE) break;
    }
    const known = new Set(remote.map((run) => run.id));
    const missing = runsStore.get().filter((run) => !known.has(run.id));
    mergeRuns(remote);
    await upload(missing);

    const { data, error } = await supabase.from("settings").select("data").maybeSingle();
    if (error) throw error;
    if (data) {
      const settings = cleanSettings(data.data);
      uploaded = JSON.stringify(settings);
      saveSettings(settings);
    } else {
      await uploadSettings();
    }
    patch({ sync: "idle" });
  } catch {
    patch({ sync: "failed" });
  }
}

let settingsTimer: ReturnType<typeof setTimeout>;
let started = false;

/** Call once on page load. Connects only if someone is signed in. */
export function startAccount() {
  if (started || !accountsEnabled) return;
  started = true;
  const failed = () => patch({ sync: "failed" });

  onRunAdded((run) => {
    if (sessionStore.get().account) upload([run]).catch(failed);
  });
  settingsStore.subscribe(() => {
    if (!sessionStore.get().account || sessionStore.get().sync === "syncing") return;
    clearTimeout(settingsTimer);
    settingsTimer = setTimeout(() => {
      if (JSON.stringify(getSettings()) !== uploaded) uploadSettings().catch(failed);
    }, 1500);
  });

  let signedIn = false;
  try {
    signedIn = localStorage.getItem(AUTH_KEY) !== null;
  } catch {
    // Storage is blocked, so nobody can be signed in.
  }
  // Links in Supabase's emails come back with the session in the URL.
  if (signedIn || location.hash.includes("access_token=")) void connect();
}

// --- signing in and out -----------------------------------------------------

const friendly = (message: string) =>
  /fetch|network/i.test(message)
    ? "Can't reach the account server right now. Your runs are still saved in this browser."
    : message;

// Each of these gives back an error message, or null when it worked.

export async function signIn(email: string, password: string) {
  const supabase = await connect();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error && friendly(error.message);
}

export async function signUp(name: string, email: string, password: string) {
  const supabase = await connect();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name }, emailRedirectTo: `${location.origin}/profile` },
  });
  return { error: error && friendly(error.message), confirm: !error && !data.session };
}

export async function signOut() {
  const supabase = await connect();
  await supabase.auth.signOut({ scope: "local" });
}

/** Deletes every run, on the account too if there is one. */
export async function deleteRuns() {
  const { account } = sessionStore.get();
  if (account) {
    const supabase = await connect();
    const { error } = await supabase.from("runs").delete().eq("user_id", account.id);
    if (error) return friendly(error.message);
  }
  clearRuns();
  return null;
}
