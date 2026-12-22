// Cloud history, device outbox, and the merge between local runs and a signed-in player's history file.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { client } from "./api";
import { createOutbox, currentBudget } from "./sync";
import { packHistory, readHistory } from "./history";
import { DEFAULTS, cleanSettings, type Settings } from "./settings-data";
import type { Run } from "./model";
import { GUEST_SERVER_RUNS, mergeRuns } from "./storage";

type SetRuns = (update: Run[] | ((prev: Run[]) => Run[])) => void;

export function useCloudSync({
  signedIn, runs, setRuns, setSettings, saved,
}: {
  signedIn: boolean;
  runs: Run[];
  setRuns: SetRuns;
  setSettings: (settings: Settings) => void;
  saved: { current: { runs: Run[]; settings: Settings } };
}) {
  const cloud = client.useQuery("myData");
  const clearCloudRuns = client.useMutation("clearRuns");
  const sync = client.useMutation("sync");
  const syncRef = useRef(sync);
  syncRef.current = sync;
  // A signed-in player's history file (see history.ts). key: the file this device's runs include. dirty: runs
  // changed since. base: the runs list last known to match the file, so loading it doesn't count as a change.
  // ready: the file was read (or there is none), so uploading can't lose runs.
  const historyFile = useRef<{ key: string | null; ready: boolean; dirty: boolean; version: number; base: Run[] | null; upload: { key: string; version: number } | null }>({ key: null, ready: false, dirty: false, version: 0, base: null, upload: null });
  const runsRef = useRef<Run[]>(runs);
  runsRef.current = runs;
  const cloudRef = useRef<typeof cloud>(cloud);
  cloudRef.current = cloud;
  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;
  const identityLoaded = useRef(false);
  const serverLegacyAt = useRef<Map<string, number>>(new Map());
  const [, setRankingVersion] = useState(0);
  // Saves wait here and go out together (see sync.ts): the deploy's daily writes are shared by every player.
  const outbox = useMemo(() => createOutbox((batch) => syncRef.current(batch), {
    pending: () => signedInRef.current && historyFile.current.dirty,
    prepare: prepareHistory,
    sent: historySent,
    failed: (extra) => { if (extra?.history) dropUpload(); },
    rankingChanged: () => setRankingVersion((version) => version + 1),
  }), []);

  function markHistoryDirty() {
    historyFile.current.dirty = true;
    historyFile.current.version++;
    outbox.poke(currentBudget().flushMs);
  }
  /** Uploads a new history file for the next sync. If another device saved a newer one, merges it in first. */
  async function prepareHistory(): Promise<Record<string, unknown> | null> {
    if (!signedInRef.current || !historyFile.current.ready || !historyFile.current.dirty) return null;
    const current = cloudRef.current?.history ?? null;
    if (!current) historyFile.current.key = null;
    else if (current.key !== historyFile.current.key) {
      const theirs = await readHistory<Run>(current.url);
      const merged = mergeRuns(theirs, runsRef.current);
      runsRef.current = merged;
      historyFile.current.base = merged;
      setRuns(merged);
      historyFile.current.key = current.key;
    }
    const all = runsRef.current;
    const version = historyFile.current.version;
    const uploaded = await client.storage.upload(await packHistory(all));
    historyFile.current.upload = { key: uploaded.key, version };
    return { history: { key: uploaded.key, url: uploaded.url, count: all.length, replaces: historyFile.current.key } };
  }
  function historySent(result: unknown, extra: Record<string, unknown> | null) {
    const upload = historyFile.current.upload;
    if (!extra?.history || !upload) return;
    historyFile.current.upload = null;
    if ((result as { history?: unknown } | null)?.history === "ok") {
      const old = historyFile.current.key;
      historyFile.current.key = upload.key;
      if (old && old !== upload.key) void client.storage.delete(old).catch(() => {});
      if (historyFile.current.version === upload.version) historyFile.current.dirty = false;
    } else {
      // Another device saved first. Drop this upload; the next send reads their file, merges, and uploads again.
      void client.storage.delete(upload.key).catch(() => {});
      outbox.poke(5_000);
    }
  }
  function dropUpload() {
    const upload = historyFile.current.upload;
    historyFile.current.upload = null;
    if (upload) void client.storage.delete(upload.key).catch(() => {});
  }
  function clearAllRuns() {
    const none: Run[] = [];
    setRuns(none);
    outbox.clearRuns();
    historyFile.current = { key: null, ready: historyFile.current.ready, dirty: false, version: historyFile.current.version + 1, base: none, upload: null };
    void clearCloudRuns().then((key) => { if (key) void client.storage.delete(key).catch(() => {}); }).catch(() => {});
  }

  // Send what's waiting when the tab is hidden: the player may be leaving, and the send replaces the timed one.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") void outbox.flush(); };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);

  useEffect(() => {
    if (!cloud || identityLoaded.current) return;
    identityLoaded.current = true;
    void (async () => {
      const serverRuns = cloud.runs.map((payload) => { try { return JSON.parse(payload) as Run; } catch { return null; } }).filter((run): run is Run => !!run);
      let fileRuns: Run[] = [];
      let fileRead = !cloud.history;
      if (cloud.history) {
        try { fileRuns = await readHistory<Run>(cloud.history.url); fileRead = true; historyFile.current.key = cloud.history.key; }
        catch { /* not readable now: never upload over it (the server would refuse anyway); retried at the next save */ }
      }
      const merged = mergeRuns(fileRuns, serverRuns, saved.current.runs);
      setRuns(merged);
      for (const run of serverRuns) if (typeof run.legacyAt === "number") serverLegacyAt.current.set(run.id, run.legacyAt);
      if (signedIn) {
        // Everything goes in the history file. Upload when this device or the database has runs the file lacks.
        const inFile = new Set(fileRuns.map((run) => run.id));
        historyFile.current.base = merged;
        historyFile.current.ready = fileRead;
        if (fileRead && (serverRuns.length > 0 || merged.some((run) => !inFile.has(run.id)))) markHistoryDirty();
      } else {
        // Guests keep their newest runs in the database as a backup; queue only those the server lacks.
        const onServer = new Set(serverRuns.map((run) => run.id));
        outbox.addMissing(merged.slice(0, GUEST_SERVER_RUNS).filter((run) => !onServer.has(run.id)).map((run) => ({ runId: run.id, startedAt: run.startedAt, payload: JSON.stringify(run) })));
      }
      // Settings changed here and not yet sent beat the cloud copy.
      if (outbox.pendingSettings() !== undefined) { /* keep this device's settings */ }
      else if (cloud.settings) {
        try { const synced = cleanSettings(JSON.parse(cloud.settings)); setSettings(synced); }
        catch { /* use local defaults */ }
      } else if (saved.current.settings !== DEFAULTS) outbox.setSettings(JSON.stringify(saved.current.settings));
      outbox.resume();
    })();
  }, [cloud]);

  // A signed-in player's runs changed (a run, a route verdict): the history file needs a new copy.
  useEffect(() => {
    if (!signedIn || !historyFile.current.ready || runs === historyFile.current.base) return;
    historyFile.current.base = runs;
    markHistoryDirty();
  }, [runs, signedIn]);

  return { outbox, clearAllRuns, serverLegacyAt, identityLoaded, cloudLoaded: !!cloud };
}
