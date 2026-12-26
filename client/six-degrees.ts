export type ShortestPathInfo = { source: string; target: string; paths: string[][] };

export async function shortestPathInfo(source: string, target: string): Promise<ShortestPathInfo> {
  const response = await fetch("https://api.sixdegreesofwikipedia.com/paths", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, target }) });
  if (!response.ok) throw new Error("lookup failed");
  const data = await response.json() as {
    paths: number[][];
    pages: Record<string, { title: string }>;
    sourcePageTitle?: string;
    targetPageTitle?: string;
  };
  return {
    source: data.sourcePageTitle || source,
    target: data.targetPageTitle || target,
    paths: data.paths.map((path) => path.map((id) => data.pages[id]?.title ?? "")),
  };
}

export async function shortestPaths(source: string, target: string) {
  return (await shortestPathInfo(source, target)).paths;
}
