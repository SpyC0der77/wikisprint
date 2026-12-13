export interface Routes {
  /** Clicks in the shortest route. */
  clicks: number;
  /** Equally short routes, each a list of titles. Capped, some pairs have thousands. */
  paths: string[][];
  total: number;
}

const known = new Map<string, Routes>();

/** Asks Six Degrees of Wikipedia for the shortest routes between two articles. */
export async function shortestRoutes(from: string, to: string): Promise<Routes> {
  const key = `${from}>${to}`;
  const saved = known.get(key);
  if (saved) return saved;

  const res = await fetch("https://api.sixdegreesofwikipedia.com/paths", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: from, target: to }),
  });
  if (!res.ok) throw new Error(`Six Degrees returned ${res.status}`);
  const data = (await res.json()) as { paths: number[][]; pages: Record<string, { title: string }> };
  const paths = data.paths.slice(0, 30).map((path) => path.map((id) => data.pages[id].title));
  const routes = { clicks: (paths[0]?.length ?? 1) - 1, paths, total: data.paths.length };
  known.set(key, routes);
  return routes;
}
