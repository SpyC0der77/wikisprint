"use client";

import { Waypoints } from "lucide-react";
import { useState } from "react";
import { shortestRoutes, type Routes } from "@/lib/routes";

const SHOWN = 5;

/** Looks up the shortest routes, only once the player asks. */
export function BestRoute({ from, to }: { from: string; to: string }) {
  const [state, setState] = useState<"idle" | "loading" | "failed" | Routes>("idle");

  if (typeof state === "string") {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          className="text-btn"
          disabled={state === "loading"}
          onClick={() => {
            setState("loading");
            shortestRoutes(from, to).then(setState, () => setState("failed"));
          }}
        >
          <Waypoints className="size-[1.1em]" aria-hidden />
          {state === "loading" ? "finding the shortest route" : state === "failed" ? "try again" : "view the shortest route"}
        </button>
        {state === "failed" && <span className="text-error">Six Degrees of Wikipedia didn&apos;t answer.</span>}
      </div>
    );
  }

  return (
    <section aria-label="Shortest routes" className="appear mx-auto w-full max-w-3xl text-center">
      <p className="mb-3 text-sub">
        {state.total === 0 ? (
          "No route exists between these two."
        ) : (
          <>
            shortest is <span className="text-main">{state.clicks} {state.clicks === 1 ? "click" : "clicks"}</span>, with{" "}
            {state.total.toLocaleString()} {state.total === 1 ? "route" : "routes"}
          </>
        )}
      </p>
      <ul className="flex flex-col gap-2">
        {state.paths.slice(0, SHOWN).map((path) => (
          <li key={path.join(">")}>
            {path.map((title, i) => (
              <span key={title}>
                {i > 0 && <span className="text-sub"> → </span>}
                {title}
              </span>
            ))}
          </li>
        ))}
      </ul>
      <a
        className="text-btn mt-2 text-sm"
        href={`https://www.sixdegreesofwikipedia.com/?source=${encodeURIComponent(from)}&target=${encodeURIComponent(to)}`}
        target="_blank"
        rel="noreferrer"
      >
        see them all on six degrees of wikipedia
      </a>
    </section>
  );
}
