// A signed-in player's full run history lives in one private file in Lakebed object storage, not in the database
// (which holds 1 MiB for the whole deploy). Only the browser can upload, and only for signed-in players.
import { getIdentity } from "lakebed/client";

const GZIP = typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";

/** Packs runs into a file: gzipped JSON where the browser can, plain JSON otherwise. */
export async function packHistory(runs: unknown[]): Promise<Blob> {
  const text = JSON.stringify({ version: 1, runs });
  if (!GZIP) return new Blob([text], { type: "application/json" });
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Blob([await new Response(stream).arrayBuffer()], { type: "application/gzip" });
}

/** Reads a history file back. Throws if it can't be fetched or read, so callers never mistake that for "no runs". */
export async function readHistory<T>(url: string): Promise<T[]> {
  const token = getIdentity()?.token;
  const response = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" });
  if (!response.ok) throw new Error(`History file: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let text: string;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (!GZIP) throw new Error("This browser can't read a compressed history file.");
    text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  } else {
    text = new TextDecoder().decode(bytes);
  }
  const data = JSON.parse(text) as { runs?: unknown };
  if (!Array.isArray(data.runs)) throw new Error("History file has no runs.");
  return data.runs as T[];
}
