import {
  MAX_VERIFIED_CLICKS, SLACK_MS, computeDaily, finishMessage, judgeRun, parseRun, resolver, rulesPrefix, sha256, sign, startToken, toBase64Url, verifyRoute,
} from "../shared/judge.ts";
import type { AskWiki, JudgeDeps, ParsedRun, Step, Verdict } from "../shared/judge.ts";
import test from "node:test";
import assert from "node:assert/strict";

const SECRET = "test-secret-0123456789";
const OWNER = "player-1";
const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);
const START = NOW - 60_000;
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function chain(clicks: number): Step[] {
  return Array.from({ length: clicks + 1 }, (_, i) => ({ title: `T${i}` }));
}

function linksEcho(calls?: Record<string, string>[]): AskWiki {
  return async (params) => {
    calls?.push(params);
    if (params.prop !== "links") return null;
    const sources = params.titles.split("|");
    const links = params.pltitles.split("|");
    if (sources.length !== links.length) return null;
    return { query: { pages: sources.map((title, i) => ({ title, links: [{ title: links[i] }] })) } };
  };
}

// ---------- parseRun ----------

test("parseRun accepts a valid payload and normalizes optional fields", () => {
  const parsed = parseRun(JSON.stringify({
    outcome: "finished", timeMs: 12345.6, rules: "nofind", daily: "2026-12-19",
    steps: [{ title: "Start", at: 0 }, { title: "Target", at: 12345, via: "target link", back: true }],
    start: { at: 1000, token: "abc" },
  }));
  assert.deepEqual(parsed, {
    outcome: "finished", timeMs: 12346, rules: "nofind", daily: "2026-12-19",
    steps: [{ title: "Start" }, { title: "Target", via: "target link", back: true }],
    start: { at: 1000, token: "abc" },
  });
});

test("parseRun drops invalid optional fields instead of rejecting the run", () => {
  const parsed = parseRun(JSON.stringify({
    outcome: "finished", timeMs: 5000, rules: "other", daily: "yesterday",
    steps: [{ title: "A", via: "", back: "yes" }, { title: "B", via: "B" }],
    start: { at: 1 },
  }));
  assert.deepEqual(parsed, {
    outcome: "finished", timeMs: 5000, rules: "classic", daily: undefined,
    steps: [{ title: "A" }, { title: "B" }], start: undefined,
  });
  assert.equal(parseRun(JSON.stringify({ outcome: "finished", timeMs: 5000, daily: "2026-02-30", steps: [{ title: "A" }, { title: "B" }] }))?.daily, undefined);
  assert.equal(parseRun(JSON.stringify({ outcome: "finished", timeMs: 5000, steps: [{ title: "A" }, { title: "B" }], start: { at: "1", token: "x" } }))?.start, undefined);
});

test("parseRun rejects malformed payloads", () => {
  assert.equal(parseRun("not json"), null);
  assert.equal(parseRun("null"), null);
  assert.equal(parseRun("42"), null);
  const base = { outcome: "finished", timeMs: 1000, steps: [{ title: "A" }] };
  for (const bad of [
    { ...base, timeMs: 0 },
    { ...base, timeMs: -1 },
    { ...base, timeMs: Number.NaN },
    { ...base, timeMs: 86_400_001 },
    { ...base, timeMs: "1000" },
    { ...base, steps: [] },
    { ...base, steps: "nope" },
    { ...base, steps: [{ title: "" }] },
    { ...base, steps: [{ title: "x".repeat(301) }] },
    { ...base, steps: [null] },
    { ...base, steps: Array.from({ length: 1001 }, (_, i) => ({ title: `T${i}` })) },
  ]) {
    assert.equal(parseRun(JSON.stringify(bad)), null, JSON.stringify(bad).slice(0, 80));
  }
});

// ---------- signing ----------

test("toBase64Url is URL-safe, unpadded and reversible", async () => {
  const bytes = new Uint8Array([0xfb, 0xff, 0xbf, 0x00]).buffer;
  const encoded = toBase64Url(bytes);
  assert.equal(encoded, "-_-_AA");
  assert.match(await sha256("hello"), /^[\w-]+$/);
});

test("sha256 and sign are stable and secret-dependent", async () => {
  assert.equal(await sha256(""), "47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU");
  const a = await sign("secret-a", "message");
  assert.equal(a, await sign("secret-a", "message"));
  assert.notEqual(a, await sign("secret-b", "message"));
  assert.notEqual(a, await sign("secret-a", "other"));
  assert.equal(await startToken("secret-a", "user", 123), await sign("secret-a", "start|user|123"));
});

test("finishMessage includes provisional status so tokens cannot be swapped", async () => {
  assert.equal(finishMessage("u", "r", "h", ["b1", "b2"]), "finish|u|r|h|b1\nb2");
  assert.equal(finishMessage("u", "r", "h", ["b1", "b2"], true), "finish|u|r|h|b1\nb2|provisional");
  assert.equal(finishMessage("u", "r", "h", [], false), finishMessage("u", "r", "h", []));
  assert.notEqual(await sign(SECRET, finishMessage("u", "r", "h", ["b"], false)), await sign(SECRET, finishMessage("u", "r", "h", ["b"], true)));
});

// ---------- resolver ----------

test("resolver follows normalized titles and redirects", () => {
  const resolve = resolver({
    query: {
      normalized: [{ from: "start", to: "Start" }],
      redirects: [{ from: "Start", to: "Start (disambiguation)" }, { from: "Start (disambiguation)", to: "Final" }],
    },
  });
  assert.equal(resolve("start"), "Final");
  assert.equal(resolve("Final"), "Final");
  assert.equal(resolve("unknown"), "unknown");
  assert.equal(resolver(undefined)("x"), "x");
});

// ---------- verifyRoute ----------

test("verifyRoute rejects too few steps and routes over the click cap without calling Wikipedia", async () => {
  let calls = 0;
  const ask: AskWiki = async () => { calls++; return null; };
  assert.equal(await verifyRoute([{ title: "A" }], ask), "bad");
  assert.equal(await verifyRoute(chain(MAX_VERIFIED_CLICKS + 1), ask), "bad");
  assert.equal(calls, 0);
});

test("verifyRoute rejects a back step to a page not yet visited", async () => {
  let calls = 0;
  const ask: AskWiki = async () => { calls++; return null; };
  assert.equal(await verifyRoute([{ title: "A" }, { title: "B", back: true }], ask), "bad");
  assert.equal(await verifyRoute([{ title: "A" }, { title: "A", back: true }], ask), "ok");
  assert.equal(calls, 0);
});

test("verifyRoute accepts a back step to a visited page without checking it as a link", async () => {
  let calls = 0;
  const ask: AskWiki = async (params) => {
    calls++;
    assert.equal(params.prop, "links");
    return { query: { pages: [{ title: "A", links: [{ title: "B" }, { title: "C" }] }, { title: "B", links: [] }] } };
  };
  const verdict = await verifyRoute([{ title: "A" }, { title: "B" }, { title: "A", back: true }, { title: "C" }], ask);
  assert.equal(verdict, "ok");
  assert.equal(calls, 1);
});

test("verifyRoute checks redirect landings for via steps", async () => {
  const calls: Record<string, string>[] = [];
  const steps: Step[] = [{ title: "start" }, { title: "Target", via: "bar" }];
  const ask: AskWiki = async (params) => {
    calls.push(params);
    if (!params.prop) return { query: { redirects: [{ from: "bar", to: "Target" }] } };
    return {
      query: {
        normalized: [{ from: "start", to: "Start" }, { from: "bar", to: "Bar" }],
        pages: [{ title: "Start", links: [{ title: "Bar" }] }],
      },
    };
  };
  assert.equal(await verifyRoute(steps, ask), "ok");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].titles, "bar");
  assert.equal(calls[1].pltitles, "bar");

  const badCalls: Record<string, string>[] = [];
  const badAsk: AskWiki = async (params) => {
    badCalls.push(params);
    return { query: { redirects: [{ from: "bar", to: "Elsewhere" }] } };
  };
  assert.equal(await verifyRoute(steps, badAsk), "bad");
  assert.equal(badCalls.length, 1);
});

test("verifyRoute reports unknown when Wikipedia cannot answer", async () => {
  const nullAsk: AskWiki = async () => null;
  assert.equal(await verifyRoute(chain(1), nullAsk), "unknown");

  const viaNull: AskWiki = async (params) => (params.prop ? { query: { pages: [] } } : null);
  assert.equal(await verifyRoute([{ title: "A" }, { title: "B", via: "b" }], viaNull), "unknown");

  const continued: AskWiki = async () => ({ continue: { plcontinue: "x" }, query: { pages: [] } });
  assert.equal(await verifyRoute(chain(1), continued), "unknown");
});

test("verifyRoute rejects missing pages and missing links", async () => {
  assert.equal(await verifyRoute(chain(1), async () => ({ query: { pages: [{ title: "T0", links: [] }] } })), "bad");
  assert.equal(await verifyRoute(chain(1), async () => ({ query: { pages: [{ title: "T0", links: [{ title: "Other" }] }] } })), "bad");
  assert.equal(await verifyRoute(chain(1), async () => ({ query: { pages: [{ title: "Wrong", links: [{ title: "T1" }] }] } })), "bad");
});

test("verifyRoute resolves normalized source titles and link text", async () => {
  const ask: AskWiki = async () => ({
    query: {
      normalized: [{ from: "t0", to: "T0" }, { from: "t1", to: "T1" }],
      pages: [{ title: "T0", links: [{ title: "T1" }] }],
    },
  });
  assert.equal(await verifyRoute([{ title: "t0" }, { title: "t1" }], ask), "ok");
});

test("verifyRoute chunks link checks into batches of 40 pairs", async () => {
  const calls: Record<string, string>[] = [];
  const ask = linksEcho(calls);
  assert.equal(await verifyRoute(chain(40), ask), "ok");
  assert.equal(calls.length, 1);
  calls.length = 0;
  assert.equal(await verifyRoute(chain(41), ask), "ok");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].titles.split("|").length, 40);
  assert.equal(calls[1].titles.split("|").length, 1);
});

test("verifyRoute accepts exactly the click cap and rejects one more", async () => {
  assert.equal(MAX_VERIFIED_CLICKS, 120);
  assert.equal(await verifyRoute(chain(120), linksEcho()), "ok");
  assert.equal(await verifyRoute(chain(121), linksEcho()), "bad");
});

test("verifyRoute chunks via checks into batches of 50", async () => {
  const calls: Record<string, string>[] = [];
  const steps: Step[] = [{ title: "Start" }];
  for (let i = 1; i <= 51; i++) steps.push({ title: `T${i}`, via: `V${i}` });
  const ask: AskWiki = async (params) => {
    calls.push(params);
    if (!params.prop) {
      const vias = params.titles.split("|");
      return { query: { redirects: vias.map((via) => ({ from: via, to: `T${via.slice(1)}` })) } };
    }
    const sources = params.titles.split("|");
    const links = params.pltitles.split("|");
    return { query: { pages: sources.map((title, i) => ({ title, links: [{ title: links[i] }] })) } };
  };
  assert.equal(await verifyRoute(steps, ask), "ok");
  assert.equal(calls.length, 4);
  assert.equal(calls[0].titles.split("|").length, 50);
  assert.equal(calls[1].titles, "V51");
  assert.equal(calls[2].titles.split("|").length, 40);
  assert.equal(calls[3].titles.split("|").length, 11);
});

// ---------- computeDaily ----------

test("computeDaily skips unusable candidates and resolves the first valid pair", async () => {
  const calls: Record<string, string>[] = [];
  const candidates: [string, string][] = [
    ["Same", "Same"],
    ["Missing", "B"],
    ["OneClick", "Target"],
    ["start", "target"],
  ];
  const ask: AskWiki = async (params) => {
    calls.push(params);
    if (!params.prop) {
      if (params.titles === "Same|Same") return { query: { pages: [{ title: "Same" }, { title: "Same" }] } };
      if (params.titles === "Missing|B") return { query: { pages: [{ title: "Missing", missing: true }, { title: "B" }] } };
      if (params.titles === "OneClick|Target") return { query: { pages: [{ title: "OneClick" }, { title: "Target" }] } };
      if (params.titles === "start|target") {
        return {
          query: {
            normalized: [{ from: "start", to: "Start" }],
            redirects: [{ from: "target", to: "Target" }],
            pages: [{ title: "Start" }, { title: "Target" }],
          },
        };
      }
    } else if (params.titles === "OneClick") {
      return { query: { pages: [{ title: "OneClick", links: [{ title: "Target" }] }] } };
    } else if (params.titles === "Start") {
      return { query: { pages: [{ title: "Start", links: [] }] } };
    }
    return null;
  };
  assert.deepEqual(await computeDaily(candidates, ask), { from: "Start", to: "Target" });
  assert.equal(calls.length, 6);
});

test("computeDaily returns null when Wikipedia fails mid-lookup", async () => {
  const namesFail: AskWiki = async () => null;
  assert.equal(await computeDaily([["A", "B"], ["C", "D"]], namesFail), null);

  const linksFail: AskWiki = async (params) => (params.prop ? null : { query: { pages: [{ title: "A" }, { title: "B" }] } });
  assert.equal(await computeDaily([["A", "B"], ["C", "D"]], linksFail), null);
});

test("computeDaily returns null when every candidate is one click or missing", async () => {
  const ask: AskWiki = async (params) => (params.prop
    ? { query: { pages: [{ title: params.titles, links: [{ title: "Anything" }] }] } }
    : { query: { pages: [{ title: "A" }, { title: "B" }] } });
  assert.equal(await computeDaily([["A", "B"], ["C", "D"]], ask), null);
});

// ---------- judgeRun ----------

function makeDeps(overrides: Partial<JudgeDeps> = {}): JudgeDeps {
  return {
    ownerId: OWNER, now: NOW, secret: SECRET,
    verify: async () => "ok",
    dailyPair: async () => null,
    dayKey,
    ...overrides,
  };
}

async function signed(startAt = START, owner = OWNER): Promise<{ at: number; token: string }> {
  return { at: startAt, token: await startToken(SECRET, owner, startAt) };
}

function makeRun(overrides: Partial<ParsedRun> = {}): ParsedRun {
  return { outcome: "finished", timeMs: 60_000, rules: "classic", steps: [{ title: "A" }, { title: "B" }], ...overrides };
}

test("judgeRun ranks a valid finished run and names its pair board", async () => {
  const run = makeRun({ start: await signed() });
  const result = await judgeRun(run, makeDeps());
  assert.deepEqual(result, { ranked: true, daily: false, boards: ["pair:A|B"], provisional: false });
  assert.equal(rulesPrefix("classic"), "");
  assert.equal(rulesPrefix("nofind"), "nofind/");
  assert.equal(rulesPrefix("links"), "links/");
});

test("judgeRun prefixes boards for non-classic modes", async () => {
  for (const rules of ["classic", "nofind", "links"]) {
    const run = makeRun({ rules, start: await signed() });
    const result = await judgeRun(run, makeDeps());
    assert.deepEqual(result.boards, [`${rulesPrefix(rules)}pair:A|B`]);
  }
});

test("judgeRun rejects unfinished, too-short and same-article runs", async () => {
  const start = await signed();
  assert.equal((await judgeRun(makeRun({ outcome: "quit", start }), makeDeps())).ranked, false);
  assert.equal((await judgeRun(makeRun({ outcome: "time", start }), makeDeps())).ranked, false);
  assert.equal((await judgeRun(makeRun({ steps: [{ title: "A" }], start }), makeDeps())).ranked, false);
  assert.equal((await judgeRun(makeRun({ steps: [{ title: "A" }, { title: "A" }], start }), makeDeps())).ranked, false);
});

test("judgeRun requires a signed server start time", async () => {
  assert.equal((await judgeRun(makeRun(), makeDeps())).reason, "This run has no server start time, so it isn't ranked.");
  assert.equal((await judgeRun(makeRun({ start: await signed() }), makeDeps({ secret: null }))).reason, "This run has no server start time, so it isn't ranked.");
  const forged = { at: START, token: await startToken(SECRET, "someone-else", START) };
  assert.equal((await judgeRun(makeRun({ start: forged }), makeDeps())).reason, "This run's start time didn't check out.");
  assert.equal((await judgeRun(makeRun({ start: { at: START, token: "bad" } }), makeDeps())).reason, "This run's start time didn't check out.");
  const future = NOW + 1000;
  assert.equal((await judgeRun(makeRun({ start: await signed(future) }), makeDeps())).reason, "This run's start time is in the future.");
});

test("judgeRun enforces the server clock with slack", async () => {
  const start = await signed();
  // Allowed by exactly SLACK_MS; one millisecond faster is rejected.
  const boundary = makeRun({ timeMs: NOW - START - SLACK_MS, start });
  assert.equal((await judgeRun(boundary, makeDeps())).ranked, true);
  const tooFast = makeRun({ timeMs: NOW - START - SLACK_MS - 1, start });
  assert.deepEqual(await judgeRun(tooFast, makeDeps()), {
    ranked: false, reason: "This run reached the server too late to be ranked.", daily: false, boards: [], provisional: false,
  });
});

test("judgeRun rejects bad routes and marks unknown routes provisional", async () => {
  const start = await signed();
  const bad = await judgeRun(makeRun({ start }), makeDeps({ verify: async () => "bad" }));
  assert.equal(bad.ranked, false);
  assert.equal(bad.reason, "Part of this route isn't a link on Wikipedia, so it isn't ranked.");

  const unknown = await judgeRun(makeRun({ start }), makeDeps({ verify: async () => "unknown" }));
  assert.deepEqual(unknown, { ranked: true, daily: false, boards: ["pair:A|B"], provisional: true });
});

test("judgeRun adds the daily board only for that day's matching pair", async () => {
  const start = await signed();
  const date = "2026-12-19";
  const dailyRun = makeRun({ daily: date, start });
  const deps = makeDeps({ dailyPair: async () => ({ from: "A", to: "B" }) });
  assert.deepEqual(await judgeRun(makeRun({ daily: date, rules: "nofind", start }), deps), {
    ranked: true, daily: true, boards: ["nofind/pair:A|B", `nofind/daily:${date}`], provisional: false,
  });

  const mismatch = await judgeRun(dailyRun, makeDeps({ dailyPair: async () => ({ from: "A", to: "C" }) }));
  assert.equal(mismatch.daily, false);
  assert.deepEqual(mismatch.boards, ["pair:A|B"]);

  const unavailable = await judgeRun(dailyRun, makeDeps({ dailyPair: async () => null }));
  assert.equal(unavailable.daily, false);
  assert.deepEqual(unavailable.boards, ["pair:A|B"]);
});

test("judgeRun accepts daily archive dates in the past and rejects future dates", async () => {
  const start = await signed();
  let lookups = 0;
  const deps = makeDeps({
    dailyPair: async () => { lookups++; return { from: "A", to: "B" }; },
  });
  // An archived past daily played today is checked against that day's pair.
  const archived = await judgeRun(makeRun({ daily: "2020-01-01", start }), deps);
  assert.deepEqual(archived, {
    ranked: true, daily: true, boards: ["pair:A|B", "daily:2020-01-01"], provisional: false,
  });
  assert.equal(lookups, 1);

  // A future date is ignored without asking for its pair.
  const future = await judgeRun(makeRun({ daily: "2027-01-01", start }), deps);
  assert.equal(future.daily, false);
  assert.deepEqual(future.boards, ["pair:A|B"]);
  assert.equal(lookups, 1);

  // A run crossing UTC midnight: either the start day or the check day is accepted.
  const lateStart = Date.UTC(2026, 11, 18, 23, 59, 30);
  const earlyNow = Date.UTC(2026, 11, 19, 0, 0, 30);
  const startDay = "2026-12-18";
  const checkDay = "2026-12-19";
  for (const daily of [startDay, checkDay]) {
    const overnight = makeRun({ daily, start: await signed(lateStart), timeMs: 60_000 });
    const result = await judgeRun(overnight, makeDeps({ now: earlyNow, dailyPair: async () => ({ from: "A", to: "B" }) }));
    assert.equal(result.daily, true, daily);
    assert.ok(result.boards.includes(`daily:${daily}`));
  }

  // Today's date in the run also counts.
  const today = dayKey(NOW);
  const sameDay = await judgeRun(makeRun({ daily: today, start }), makeDeps({ dailyPair: async () => ({ from: "A", to: "B" }) }));
  assert.equal(sameDay.daily, true);
});
