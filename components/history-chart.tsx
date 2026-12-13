"use client";

import { useState } from "react";
import { clicksOf, type Run } from "@/lib/runs";
import { formatTime } from "@/lib/stats";

const WIDTH = 1000;
const HEIGHT = 260;
const LEFT = 62;
const TOP = 12;
const BOTTOM = 24;
const SHOWN = 200;

function niceStep(max: number) {
  const steps = [5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600];
  return (steps.find((step) => max / 1000 / step <= 4) ?? 7200) * 1000;
}

/** Finish times in order, with a ten-run average over them. */
export function HistoryChart({ runs, decimals }: { runs: Run[]; decimals: number }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const points = runs.slice(0, SHOWN).reverse();
  if (points.length < 2) return null;

  const step = niceStep(Math.max(...points.map((run) => run.timeMs)));
  const top = Math.ceil(Math.max(...points.map((run) => run.timeMs)) / step) * step;
  const x = (i: number) => LEFT + 10 + (i / (points.length - 1)) * (WIDTH - LEFT - 20);
  const y = (ms: number) => TOP + (1 - ms / top) * (HEIGHT - TOP - BOTTOM);
  const averages = points.map((_, i) => {
    const recent = points.slice(Math.max(0, i - 9), i + 1);
    return recent.reduce((sum, run) => sum + run.timeMs, 0) / recent.length;
  });
  const active = hovered === null ? null : points[hovered];

  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-sub">
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-sub" aria-hidden /> each finish
        </span>
        <span className="flex items-center gap-2">
          <span className="h-0.5 w-5 bg-main" aria-hidden /> average of 10
        </span>
        <span className="ml-auto">last {points.length} finishes</span>
      </figcaption>
      <div className="relative">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full"
          role="img"
          aria-label={`Finish times for your last ${points.length} finished runs. The table below has the numbers.`}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const position = ((event.clientX - box.left) / box.width) * WIDTH;
            const i = Math.round(((position - LEFT - 10) / (WIDTH - LEFT - 20)) * (points.length - 1));
            setHovered(Math.min(points.length - 1, Math.max(0, i)));
          }}
          onPointerLeave={() => setHovered(null)}
        >
          {Array.from({ length: top / step + 1 }, (_, i) => i * step).map((ms) => (
            <g key={ms}>
              <line x1={LEFT} x2={WIDTH} y1={y(ms)} y2={y(ms)} stroke="var(--sub)" strokeOpacity={0.2} />
              <text x={LEFT - 10} y={y(ms) + 5} textAnchor="end" fontSize={15} fill="var(--sub)">
                {formatTime(ms, 0)}
              </text>
            </g>
          ))}
          {hovered !== null && <line x1={x(hovered)} x2={x(hovered)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="var(--sub)" strokeOpacity={0.6} />}
          {points.map((run, i) => (
            <circle key={run.id} cx={x(i)} cy={y(run.timeMs)} r={i === hovered ? 6 : 4} fill="var(--sub)" stroke="var(--bg)" strokeWidth={1.5} />
          ))}
          <polyline
            points={averages.map((ms, i) => `${x(i)},${y(ms)}`).join(" ")}
            fill="none"
            stroke="var(--main)"
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        </svg>
        {active && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-max max-w-64 rounded-lg bg-alt px-3 py-2 text-sm shadow-lg"
            style={{
              left: `${(x(hovered!) / WIDTH) * 100}%`,
              transform: `translateX(${hovered! > points.length / 2 ? "calc(-100% - 12px)" : "12px"})`,
            }}
          >
            <div className="text-main">{formatTime(active.timeMs, decimals)}, {clicksOf(active)} clicks</div>
            <div>{active.from} to {active.to}</div>
            <div className="text-sub">{new Date(active.startedAt).toLocaleDateString()}</div>
          </div>
        )}
      </div>
    </figure>
  );
}
