# wikisprint

Wikipedia speedrunning. Get from one article to another using only links, as fast as you can.

## Run locally

```sh
npx lakebed dev
```

Lakebed provides guest sessions by default, so play works without an account or setup. Google sign-in is built in. Runs and settings sync through the capsule database and guest data follows the player after sign-in.

## Build

```sh
npx lakebed build
```

## Checks

With Node 24 (which runs the TypeScript tests directly):

```sh
npm test
npm run typecheck
npm run check
```

`npm test` runs `test/judge.test.ts` and `test/budget.test.ts`; `npm run typecheck` runs `npx lakebed check`; `npm run check` runs both.

## Capsule layout

- `server/index.ts` defines the Lakebed schema, queries, and mutations.
- `server/judge.ts` holds run parsing, start/finish token signing, Wikipedia route checks, the daily pair lookup, and run judging. It has no Lakebed imports so the tests can exercise it directly.
- `client/index.tsx` is the app shell: play pair picker, keyboard shortcuts, themes/palette, race lobby wiring, and navigation. It uses the hooks below and the page components in `client/pages/`.
- `client/pages/account-page.tsx`, `pair-page.tsx`, `run-page.tsx` (including the shortest-route comparison), and `leaderboards-page.tsx` render the non-play pages.
- `client/use-run.ts` is the run engine (loading articles, clicking links, timing, quitting, finishing, and race start state).
- `client/use-cloud-sync.ts` merges local and cloud history, manages the signed-in history file, and runs the outbox hooks.
- `client/model.ts` has client types, rule/board helpers, stats, streaks, and PB helpers.
- `client/pairs.ts` has the Wikipedia pair/daily lookup helpers; `client/storage.ts` handles local runs and merge; `client/routing.tsx` handles routes and links; `client/display.ts` has link hiding, list rendering, color, and sound helpers; `client/six-degrees.ts` wraps the Six Degrees API; `client/clock.ts` handles server time and start tokens; `client/api.ts` creates the typed Lakebed client; `client/ui.tsx` has shared page sections, headings, leaderboards, and run rows.
- `client/style.ts` contains the interface and Wikipedia article styles.
- `client/race.tsx` contains the race lobby, countdown, standings, and in-run opponent strip.
- `shared/daily.ts` holds the daily-pair seed and race constants used by both sides.
- `shared/budget.ts` defines the write-budget levels, picks the current level, and sets race progress pacing/caps; `client/sync.ts` is the device outbox that follows them.
- `client/history.ts` packs and reads a signed-in player's run-history file.
- `lib/popular.json` and `public/pools/wide.json` provide the random article pools.

## Leaderboard checks

A finished run is ranked only if it passes three checks:

- It carries a signed start time from `GET /api/clock`, and its claimed time is no shorter than the server's own clock allows (with 2.5s of slack).
- Every click is a real link, checked against Wikipedia's link table. Back steps are fine when they return to a page already visited.
- A daily run is for that day's pair, which the server stores the first time it's needed.

If Wikipedia can't be reached when a run finishes, the run is ranked provisionally: the player sees the result, and a provisional finish token is queued in the device outbox. On sync, the server rechecks provisional routes against Wikipedia (up to 3 per sync call). A route that verifies is put on its boards; one that is still unreachable stays queued and is retried later; one that turns out not to be real links is never ranked. Set `WIKISPRINT_CONTACT` (a URL or address) in `.env.lakebed.server` so Wikimedia's API sees a contact in the User-Agent. A race finish needs Wikipedia to confirm the route; an unreachable check leaves the racer unverified.

## Races

"race a friend" creates a room at `/race/<code>` for up to 8 players. The host starts a 5-second countdown, everyone's clock starts at the same server time. Progress updates follow the write budget below; with two or more racers the gap is at least 2.5s for each racer in the room, and each racer sends at most 24 progress updates per race. Solo racers send no progress updates.

## Write budget

A Lakebed deploy gets 1000 writes (mutations, writable endpoints included) a day, shared by every player. To stay under it:

- A finished run is judged by the read-only `POST /api/check`, which costs no write. The player sees the verdict and rank at once, and a ranked run gets a signed finish token.
- Runs, settings, and route verdicts wait in an outbox on the device and go out together in one `sync` write.
- Every write counts itself and its player in the `usage` and `seen` tables. From today's pace and the two days before, the server projects the day's total and picks a level, returned with `/api/clock` and `/api/check`:

| Level | When | Race progress | Ordinary saves wait | A run that changes a visible board waits |
| --- | --- | --- | --- | --- |
| easy | projected under 500 | at most every 3 s | 3 min | 5 s |
| busy | projected under 850 | at most every 15 s | 10 min | 30 s |
| tight | otherwise | none (finishes only) | 30 min | 2 min |

A race's progress gap is `max(base, racers × 2.5 s)` once at least two racers are in the room, so eight racers on the easy level send every 20 s. The outbox also sends when 25 runs are waiting or the tab is hidden. If a send fails (offline, or out of writes for the day), everything stays queued for later. Deferred provisional runs are retried at least 5 minutes apart (or after the ordinary save wait, whichever is longer) and are not dropped.

The browser fetches Wikipedia articles directly. Lakebed stores run history and settings; it does not proxy article traffic.

## Where runs are stored

The database holds 1 MiB for the whole deploy, so run histories don't live there:

- **Signed-in players** keep their full history in one gzipped JSON file in Lakebed object storage. It's private, and the browser uploads it, because only signed-in players can upload and the server has no storage API. The `histories` table holds a pointer to it. A new file only replaces the one the device last read, so if another device saved in between, the server answers `conflict` and this device reads the newer file, merges, and uploads again. Replaced files are deleted.
- **Guests** keep their last 500 runs in this browser's local storage; the server keeps their newest 50 runs as a backup. When a guest signs in, everything on the device goes into their new history file, so signing in keeps every run; guest boards and settings move to the account too.

Leaderboard scores, settings, and races stay in the database; they're small.
