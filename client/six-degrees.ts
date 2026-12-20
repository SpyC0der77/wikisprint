export async function shortestPaths(source: string, target: string) {
  const response = await fetch("https://api.sixdegreesofwikipedia.com/paths", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, target }) });
  if (!response.ok) throw new Error("lookup failed");
  const data = await response.json() as { paths: number[][]; pages: Record<string, { title: string }> };
  return data.paths.map((path) => path.map((id) => data.pages[id]?.title ?? ""));
}
