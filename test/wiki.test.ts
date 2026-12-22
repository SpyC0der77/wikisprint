import test from "node:test";
import assert from "node:assert/strict";
import { clearArticlePrefetches, loadArticle, prefetchArticle } from "../client/wiki.ts";

const missing = () => new Response(null, { status: 404 });

test("clicking an in-flight prefetch shares its request and preserves the next queued article", { timeout: 3000 }, async () => {
  const fetchBefore = globalThis.fetch;
  const titles: string[] = [];
  let finishFirst!: (response: Response) => void;
  const firstResponse = new Promise<Response>((resolve) => { finishFirst = resolve; });
  let firstStarted!: () => void;
  const started = new Promise<void>((resolve) => { firstStarted = resolve; });
  globalThis.fetch = async (input) => {
    const title = String(input).split("/").at(-1)!;
    titles.push(title);
    if (title !== "First") return missing();
    firstStarted();
    return firstResponse;
  };
  try {
    prefetchArticle("First");
    await started;
    prefetchArticle("Second");
    const clicked = loadArticle("First");
    finishFirst(missing());
    await assert.rejects(clicked, /no article/);
    await assert.rejects(loadArticle("Second"), /no article/);
    assert.deepEqual(titles, ["First", "Second"]);
  } finally {
    clearArticlePrefetches();
    globalThis.fetch = fetchBefore;
  }
});

test("a click cancels an unrelated in-flight prefetch and drops the old page's queue", { timeout: 3000 }, async () => {
  const fetchBefore = globalThis.fetch;
  const titles: string[] = [];
  let backgroundStarted!: () => void;
  const started = new Promise<void>((resolve) => { backgroundStarted = resolve; });
  let cancelled = false;
  globalThis.fetch = async (input, options) => {
    const title = String(input).split("/").at(-1)!;
    titles.push(title);
    if (title !== "Background") return missing();
    return new Promise<Response>((_, reject) => {
      options?.signal?.addEventListener("abort", () => {
        cancelled = true;
        reject(options.signal?.reason);
      }, { once: true });
      backgroundStarted();
    });
  };
  try {
    prefetchArticle("Background");
    await started;
    prefetchArticle("Old_page");
    const clicked = loadArticle("Clicked");
    clearArticlePrefetches();
    await assert.rejects(clicked, /no article/);
    assert.equal(cancelled, true);
    assert.deepEqual(titles, ["Background", "Clicked"]);
    await assert.rejects(loadArticle("Old page"), /no article/);
    assert.deepEqual(titles, ["Background", "Clicked", "Old_page"]);
  } finally {
    clearArticlePrefetches();
    globalThis.fetch = fetchBefore;
  }
});
