import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { RankingStatus } from "./sync";

const rankingBadges = {
  checking: { label: "Checking route", message: "We’re checking your route against Wikipedia.", tone: "neutral" },
  pending: { label: "Verification pending", message: "Wikipedia was unavailable. We’ll retry automatically.", tone: "neutral" },
  queued: { label: "Verified · awaiting sync", message: "Your route passed verification. The score is waiting to sync with the leaderboard.", tone: "neutral" },
  ranked: { label: "Ranked", message: "Your score was posted to the leaderboard.", tone: "verified" },
  verified: { label: "Verified", message: "Your route passed verification. The leaderboard keeps your existing best time.", tone: "verified" },
  unranked: { label: "Unranked", message: "Your run is in your history.", tone: "warning" },
  "posting-failed": { label: "Posting unconfirmed", message: "Leaderboard placement could not be confirmed.", tone: "warning" },
  unknown: { label: "Status unavailable", message: "Leaderboard status is unavailable for this run.", tone: "neutral" },
  legacy: { label: "Unranked", message: "This route no longer verifies.", tone: "warning" },
} satisfies Record<RankingStatus["status"] | "legacy", { label: string; message: string; tone: string }>;

export function RankingBadge({ ranking, legacyBroken }: { ranking: RankingStatus; legacyBroken: boolean }) {
  const badge = rankingBadges[legacyBroken ? "legacy" : ranking.status];
  const tooltipId = useId();
  const root = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState<"hover" | "focus" | "pinned" | null>(null);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(null);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(null);
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape, true);
    };
  }, [open]);

  return <span class="result-ranking" ref={root}
    onPointerEnter={(event) => {
      if (event.pointerType !== "touch") setOpen((current) => current ?? "hover");
    }}
    onPointerLeave={() => setOpen((current) => (current === "hover" ? null : current))}>
    <span class="sr-only" role="status" aria-atomic="true">Verification status: {badge.label}</span>
    <button type="button" class={`chip verification-badge verification-badge-${badge.tone}`}
      aria-describedby={tooltipId}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) setOpen("focus");
      }}
      onBlur={() => setOpen(null)}
      onClick={() => setOpen((current) => (current === "pinned" ? null : "pinned"))}>
      {badge.label}<span class="verification-info" aria-hidden="true">i</span>
    </button>
    <span class="verification-tooltip" id={tooltipId} role="tooltip" hidden={!open}>
      <span class="verification-tooltip-content">
        {badge.message}
        {!legacyBroken && ranking.detail && <> {ranking.detail}</>}
      </span>
    </span>
  </span>;
}
