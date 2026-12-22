import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { cleanSettings, type Settings } from "./settings-data";
import type { Run } from "./model";
import type { RankingStatus } from "./sync";
import { mergeRuns } from "./storage";

type SetRuns = (update: Run[] | ((prev: Run[]) => Run[])) => void;
type Status = "ranked" | "verified" | "pending" | "unranked" | "posting-failed" | "unknown";
export function useCloudSync({
  signedIn,
  runs,
  setRuns,
  setSettings,
  saved,
}: {
  signedIn: boolean;
  runs: Run[];
  setRuns: SetRuns;
  setSettings: (settings: Settings) => void;
  saved: { current: { runs: Run[]; settings: Settings } };
}) {
  const cloud = useQuery(api.history.list, {});
  const player = useQuery(api.identity.current, {});
  const saveRun = useMutation(api.history.saveRun);
  const saveSettings = useMutation(api.history.saveSettings);
  const clear = useMutation(api.history.clearRuns);
  const saveVerdict = useMutation(api.history.verdict);
  const identityLoaded = useRef(false);
  const serverLegacyAt = useRef(new Map<string, number>());
  const owner = useRef<string | null>(null);
  const latest = useRef(runs);
  latest.current = runs;
  const statuses = useRef(new Map<string, RankingStatus>());
  const [, refresh] = useState(0);
  const mutations = useRef({ saveRun, saveSettings, clear });
  mutations.current = { saveRun, saveSettings, clear };
  useEffect(() => {
    if (!player || !cloud) return;
    const changed = owner.current !== player.userId;
    if (changed) {
      owner.current = player.userId;
      identityLoaded.current = false;
      statuses.current.clear();
      serverLegacyAt.current.clear();
    }
    const remote: Run[] = [];
    for (const row of cloud.runs) {
      try {
        const run = JSON.parse(row.payload) as Run;
        if (!run || typeof run.id !== "string") continue;
        if (row.legacyAt !== undefined) {
          run.legacyAt = row.legacyAt;
          run.legacy = row.legacy;
          serverLegacyAt.current.set(run.id, row.legacyAt);
        }
        remote.push(run);
      } catch {
        continue;
      }
      if (row.status && row.status !== "unknown")
        statuses.current.set(row.runId, {
          status: row.status as RankingStatus["status"],
          detail: statuses.current.get(row.runId)?.detail,
        });
    }
    if (!identityLoaded.current) {
      const merged = mergeRuns(remote, latest.current, saved.current.runs);
      setRuns(merged);
      const ids = new Set(cloud.runs.map((row) => row.runId));
      for (const run of merged)
        if (!ids.has(run.id))
          void mutations.current
            .saveRun({ runId: run.id, startedAt: run.startedAt, payload: JSON.stringify(run), status: "unknown" })
            .catch(() => {});
      if (cloud.settings) {
        try {
          setSettings(cleanSettings(JSON.parse(cloud.settings)));
        } catch {}
      }
      identityLoaded.current = true;
    } else {
      setRuns((prev) => {
        const merged = mergeRuns(prev, remote);
        return JSON.stringify(merged) === JSON.stringify(prev) ? prev : merged;
      });
    }
    refresh((n) => n + 1);
  }, [cloud, player?.userId, signedIn]);
  const outbox = useMemo(
    () => ({
      async addRun(run: { runId: string; startedAt: number; payload: string }, status: Status, detail?: string) {
        statuses.current.set(run.runId, { status, detail });
        refresh((n) => n + 1);
        // Successful and provisional checks already update history in the scoring transaction.
        if (status === "ranked" || status === "verified" || status === "pending") return true;
        try {
          await mutations.current.saveRun({ ...run, status });
          return true;
        } catch {
          statuses.current.set(run.runId, {
            status: "posting-failed",
            detail: "The run is saved on this device.",
          });
          refresh((n) => n + 1);
          return false;
        }
      },
      rankingFor(id: string): RankingStatus {
        return statuses.current.get(id) ?? { status: "unknown" };
      },
      addVerdict(verdict: { runId: string; broken: boolean; at: number }) {
        void saveVerdict(verdict).catch(() => {});
      },
      setSettings(payload: string) {
        void mutations.current.saveSettings({ payload }).catch(() => {});
      },
    }),
    [saveVerdict],
  );
  function clearAllRuns() {
    setRuns([]);
    statuses.current.clear();
    void mutations.current.clear().catch(() => {});
  }
  return { outbox, clearAllRuns, serverLegacyAt, identityLoaded, cloudLoaded: !!cloud && !!player };
}
