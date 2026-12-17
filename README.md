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
- `lib/popular.json` and `public/pools/wide.json` provide the random article pools.

## Leaderboard checks

A finished run is ranked only if it passes three checks:

- It carries a signed start time from `GET /api/clock`, and its claimed time is no shorter than the server's own clock allows (with 2.5s of slack).
- Every click is a real link, checked against Wikipedia's link table. Back steps are fine when they return to a page already visited.
- A daily run is for that day's pair, which the server stores the first time it's needed.

If Wikipedia can't be reached, runs are ranked anyway. Set `WIKISPRINT_CONTACT` (a URL or address) in `.env.lakebed.server` so Wikimedia's API sees a contact in the User-Agent.

## Races

"race a friend" creates a room at `/race/<code>` for up to 8 players. The host starts a 5-second countdown, everyone's clock starts at the same server time, and progress updates go out at most every 3 seconds to stay inside the deploy's daily mutation quota.

The browser fetches Wikipedia articles directly. Lakebed stores run history and settings; it does not proxy article traffic.
