# wikisprint

Wikipedia speedrunning. Get from one article to another using only links, as fast as you can.

## Run it

```sh
pnpm install
pnpm dev      # http://localhost:3000
pnpm check    # type check, lint and tests
pnpm build
```

It works without any setup. Runs and settings are saved in the browser.

## Accounts

Accounts sync runs and settings between devices through Supabase. They turn on when these are set in `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

Then run `supabase/migrations/0001_accounts.sql` against the database, in the Supabase SQL editor or with `supabase db push`. Add your site's `/profile` URL to the allowed redirect URLs, so confirmation emails come back to the right place.

## How it works

Every page is static. The browser talks to Wikipedia directly, so there is no server between a click and an article.

| File | What it does |
| --- | --- |
| `lib/wiki.ts` | Downloads, cleans and caches articles, and loads links ahead of clicks |
| `lib/game.ts` | The current pair, the run and the clock |
| `lib/pairs.ts` | Deals random pairs and keeps two downloaded in advance |
| `lib/settings.ts` | Every setting, and the options shown on the settings page |
| `lib/look.ts` | Default settings, and how they turn into CSS |
| `lib/themes.ts` | Themes |
| `lib/runs.ts`, `lib/stats.ts` | Run history and statistics |
| `lib/account.ts` | Sign in and sync |

To add a setting, put its default in `lib/look.ts` and its row in `lib/settings.ts`. The settings page, search, import and sync pick it up from there. A theme is one line in `lib/themes.ts`.

The random pools come from Wikipedia's [vital articles](https://en.wikipedia.org/wiki/Wikipedia:Vital_articles). Rebuild them with `node scripts/build-pools.mjs`.
