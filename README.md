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
- `client/style.css` contains the interface and Wikipedia article styles.
- `lib/popular.json` and `public/pools/wide.json` provide the random article pools.

The browser fetches Wikipedia articles directly. Lakebed stores run history and settings; it does not proxy article traffic.
