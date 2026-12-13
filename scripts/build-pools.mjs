// Rebuilds the random-article pools from Wikipedia's vital articles lists.
// Run: node scripts/build-pools.mjs
import { writeFile } from "node:fs/promises";

const API = "https://en.wikipedia.org/w/api.php?format=json&formatversion=2&";
const HEADERS = { "User-Agent": "wikisprint-pool-builder/1.0" };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(params) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    await pause(2000 * attempt);
    const res = await fetch(API + new URLSearchParams(params), { headers: HEADERS });
    if (res.ok) return res.json();
    console.log(`HTTP ${res.status}, retrying`);
  }
  throw new Error("Wikipedia kept refusing. Try again later.");
}

async function linksOn(page) {
  const { parse } = await get({ action: "parse", prop: "links", page });
  return parse.links.filter((link) => link.ns === 0 && link.exists).map((link) => link.title);
}

const popular = await linksOn("Wikipedia:Vital articles/Level 3");
const { query } = await get({
  action: "query", list: "allpages", apnamespace: "4", aplimit: "100",
  apprefix: "Vital articles/Level 4/", apfilterredir: "nonredirects",
});
const pages = query.allpages
  .map((page) => page.title)
  .filter((title) => title.split("/").length === 3 && !/(Article alerts|Removed)$/.test(title));

const wide = new Set(popular);
for (const page of pages) {
  const titles = await linksOn(page);
  console.log(page, titles.length);
  for (const title of titles) wide.add(title);
}

await writeFile("lib/popular.json", JSON.stringify(popular.sort()));
await writeFile("public/pools/wide.json", JSON.stringify([...wide].sort()));
console.log({ popular: popular.length, wide: wide.size });
