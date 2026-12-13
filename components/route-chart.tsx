import type { Run } from "@/lib/runs";
import { formatTime, splits } from "@/lib/stats";

/** The route of a run, with a bar for the time spent on each article. */
export function RouteChart({ run, decimals }: { run: Run; decimals: number }) {
  const rows = splits(run);
  const longest = Math.max(...rows.map((row) => row.ms), 1);
  const finished = run.outcome === "finished";

  return (
    <ol aria-label="Route and time on each article" className="flex flex-col gap-1.5">
      {rows.map((row, i) => {
        const arrived = finished && i === rows.length - 1;
        return (
          <li key={i} className="group grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3 sm:gap-4" title={`Opened at ${formatTime(row.at, decimals)}`}>
            <span className={`truncate text-right ${arrived ? "text-main" : ""}`}>
              {row.back && <span className="text-sub">back to </span>}
              {row.title}
            </span>
            {arrived ? (
              <span className="text-sm text-sub">{formatTime(row.at, decimals)} on the clock</span>
            ) : (
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-3 min-w-0.5 rounded-r bg-main transition-opacity group-hover:opacity-70"
                  style={{ width: `${(row.ms / longest) * 78}%` }}
                />
                <span className="shrink-0 text-sm text-sub tabular-nums">{(row.ms / 1000).toFixed(1)}s</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
