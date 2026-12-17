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

## Capsule layout

- `server/index.ts` defines the data tables and per-player queries and mutations.
- `client/index.tsx` contains the Preact game, Wikipedia client, settings, account views, and history.
- `client/style.ts` contains the interface and Wikipedia article styles.
- `client/race.tsx` contains the race lobby, countdown, standings, and in-run opponent strip.
- `shared/daily.ts` holds the daily-pair seed and race constants used by both sides.
- `shared/budget.ts` defines the write-budget levels, and `client/sync.ts` the outbox that follows them.
- `client/history.ts` packs and reads a signed-in player's run-history file.
- `lib/popular.json` and `public/pools/wide.json` provide the random article pools.

## Leaderboard checks

A finished run is ranked only if it passes three checks:

- It carries a signed start time from `GET /api/clock`, and its claimed time is no shorter than the server's own clock allows (with 2.5s of slack).
- Every click is a real link, checked against Wikipedia's link table. Back steps are fine when they return to a page already visited.
- A daily run is for that day's pair, which the server stores the first time it's needed.

If Wikipedia can't be reached, runs are ranked anyway. Set `WIKISPRINT_CONTACT` (a URL or address) in `.env.lakebed.server` so Wikimedia's API sees a contact in the User-Agent.

## Races

"race a friend" creates a room at `/race/<code>` for up to 8 players. The host starts a 5-second countdown, everyone's clock starts at the same server time. How often racers send progress depends on the write budget (below).

## Write budget

A Lakebed deploy gets 1000 writes (mutations, writable endpoints included) a day, shared by every player. To stay under it:

- A finished run is judged by the read-only `POST /api/check`, which costs no write. The player sees the verdict and rank at once, and a ranked run gets a signed finish token.
- Runs, settings, and route verdicts wait in an outbox on the device and go out together in one `sync` write.
- Every write counts itself and its player in the `usage` and `seen` tables. From today's pace and the two days before, the server projects the day's total and picks a level, returned with `/api/clock` and `/api/check`:

| Level | When | Race progress | Ordinary saves wait | A run that changes a visible board waits |
| --- | --- | --- | --- | --- |
| easy | projected under 500 | every 3 s | 3 min | 5 s |
| busy | projected under 850 | every 15 s | 10 min | 30 s |
| tight | otherwise | none (finishes only) | 30 min | 2 min |

The outbox also sends when 25 runs are waiting or the tab is hidden. If a send fails (offline, or out of writes for the day), everything stays queued for later.

The browser fetches Wikipedia articles directly. Lakebed stores run history and settings; it does not proxy article traffic.

## Where runs are stored

The database holds 1 MiB for the whole deploy, so run histories don't live there:

- **Signed-in players** keep their full history in one gzipped JSON file in Lakebed object storage. It's private, and the browser uploads it, because only signed-in players can upload and the server has no storage API. The `histories` table holds a pointer to it. A new file only replaces the one the device last read, so if another device saved in between, the server answers `conflict` and this device reads the newer file, merges, and uploads again. Replaced files are deleted.
- **Guests** keep their full history on their device. The server keeps their newest 50 runs as a backup. When a guest signs in, those runs and everything on the device go into their new history file.

Leaderboard scores, settings, and races stay in the database; they're small.
