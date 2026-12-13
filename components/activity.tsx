import { dayKey } from "@/lib/stats";

const WEEKS = 53;
const LEVELS = [0, 25, 50, 75, 100];

/** Runs per day for the last year. */
export function Activity({ days, now }: { days: Map<string, number>; now: number }) {
  const today = new Date(now);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - (WEEKS - 1) * 7, 12);
  const busiest = Math.max(4, ...days.values());

  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12);
    const count = days.get(dayKey(date.getTime())) ?? 0;
    return { date, count, level: count === 0 ? 0 : Math.min(4, Math.ceil((count / busiest) * 4)) };
  }).filter((cell) => dayKey(cell.date.getTime()) <= dayKey(now));
  const color = (level: number) =>
    level === 0 ? "var(--alt)" : `color-mix(in srgb, var(--alt), var(--main) ${LEVELS[level]}%)`;

  const total = cells.reduce((sum, cell) => sum + cell.count, 0);
  return (
    <figure>
      <figcaption className="mb-3 flex items-center justify-between gap-4 text-sm text-sub">
        <span>{total.toLocaleString()} runs in the last year</span>
        <span className="flex items-center gap-1" aria-hidden>
          less
          {LEVELS.map((level, i) => (
            <span key={level} className="size-3 rounded-[3px]" style={{ background: color(i) }} />
          ))}
          more
        </span>
      </figcaption>
      {/* Scrolled to the end, so phones see the latest weeks first. */}
      <div className="flex flex-row-reverse overflow-x-auto pb-2">
        <div className="grid min-w-[46rem] flex-1 grid-flow-col grid-rows-7 gap-[3px]">
          {cells.map(({ date, count, level }) => (
            <div
              key={date.getTime()}
              className="aspect-square rounded-[3px]"
              style={{ background: color(level) }}
              title={`${count} ${count === 1 ? "run" : "runs"} on ${date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`}
            />
          ))}
        </div>
      </div>
    </figure>
  );
}
