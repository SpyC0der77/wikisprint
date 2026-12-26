# WikiSprint

Race from one Wikipedia article to another using only links. Astro serves the existing Preact app as a single client island. Convex handles authentication, storage, scoring, live races, and friend presence. The browser loads articles directly from Wikipedia.

## Setup

Use Node 24 and pnpm. Install with `pnpm install --frozen-lockfile`. Run `pnpm run backend` to connect a Convex project and regenerate its bindings. Set `PUBLIC_CONVEX_URL` in the local Astro environment to the deployment's HTTPS URL ending in `.convex.cloud`.

Configure [Convex Auth](https://labs.convex.dev/auth/setup/manual) for the deployment. Set `SITE_URL` to the app origin (normally `http://localhost:4321` locally), and configure the matching `JWT_PRIVATE_KEY` and `JWKS`. Register the Google OAuth callback at `https://<deployment>.convex.site/api/auth/callback/google`. Put `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` in Convex.

Set `WIKISPRINT_SECRET` in Convex to a persistent random secret of at least 32 characters for ranked runs. Set `WIKISPRINT_CONTACT` to a contact URL or address for Wikimedia. Only the public deployment URL belongs in the browser bundle.

Run `pnpm run dev` with the backend running. For production, deploy the Convex functions, build Astro with `pnpm run build` using the production deployment URL, and serve `dist/` with a fallback to `/index.html` for client routes. The included `public/_redirects` supplies this rule on hosts that support it.

## Game and social features

- Open a daily board or archive date to race the same pair in casual, normal, or link list mode. Each has its own leaderboard.
- The server checks the signed start, elapsed time, pair, and Wikipedia links. Provisional runs get an automatic server retry after a minute and then every five minutes while verification is unavailable.
- Guests use anonymous Convex accounts. Signing in with Google starts a one-time transfer of guest history, settings, and best scores. Local history is scoped to the player and keeps up to 500 runs.
- Publish a profile under Friends to appear in player search and link your name on leaderboards. Friend requests, mutual friends, and race invitations use reactive queries. Each direction allows 24 connections including pending requests.
- A visible tab reports presence every 25 seconds. Stale sessions expire after a minute. The game queues presence notifications during runs.
- Races use a shared five-second countdown and support up to eight players. Observers can watch live standings. Race progress is coalesced over 350 ms.

## Migration

The branch starts with a new Convex database. A browser on the original origin can import its existing local cache. Hosted Lakebed histories, accounts, and scores require a separate export and account mapping before cutover. Keep the original deployment available until the transfer is complete.
