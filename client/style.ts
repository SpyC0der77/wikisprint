export const styles = `@layer base, reset, wikipedia, components;
@import url("https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;700&family=Fira+Code:wght@400;700&family=IBM+Plex+Mono:wght@400;700&family=Inter:wght@400;700&family=JetBrains+Mono:wght@400;700&family=Lexend:wght@400;700&family=Nunito:wght@400;700&family=Roboto+Mono:wght@400;700&family=Source+Serif+4:wght@400;700&family=Space+Mono:wght@400;700&display=swap");
/* The same skin and site styles an article page loads, so Wikipedia's own rules do the typography. */
@import url("https://en.wikipedia.org/w/load.php?lang=en&modules=ext.cite.parsoid.styles%7Cext.cite.styles%7Cext.readingLists.bookmark.icons%2Cstyles%7Cext.tmh.player.styles%7Cext.uls.interlanguage%7Cext.visualEditor.desktopArticleTarget.noscript%7Cext.wikimediaBadges%7Cext.wikimediaBadges.ulsV2%7Cext.wikimediamessages.styles%7Cjquery.makeCollapsible.styles%7Cmediawiki.skins.legacy%7Cskins.vector.icons%2Cstyles%7Cskins.vector.search.codex.styles%7Cwikibase.client.init&only=styles&skin=vector-2022") layer(wikipedia);
@import url("https://en.wikipedia.org/w/load.php?lang=en&modules=site.styles&only=styles&skin=vector-2022") layer(wikipedia);

/* The app's reset zeroes user-agent table defaults that Wikipedia's stylesheet builds on. */
@layer reset {
  .wiki-page :where(table) { border-collapse: separate; border-spacing: 2px; }
  .wiki-page :where(th, td) { padding: 1px; }
  /* The same reset turns images into full-width blocks; Wikipedia lays them out inline. */
  .wiki-body :where(img) { display: inline; max-width: none; margin: 0; }
  /* And it makes hr inherit the text color and gives every element a solid border style;
     Wikipedia keeps the user-agent gray hr and borderless heading wrappers. */
  .wiki-body :where(hr) { color: gray; }
  .wiki-body :where(.mw-heading) { border-top-style: none; }
}
@media (max-width: 720px) { .wiki-body :where(img) { max-width: 100%; height: auto; } }

:root {
  --bg: #2b2c2e;
  --alt: #232426;
  --sub: #85878c;
  --text: #dcd8cc;
  --main: #f0b43c;
  --error: #e0605e;
  --top-inset: max(env(safe-area-inset-top, 0px), var(--visual-viewport-top, 0px));
  font-family: var(--font-ui, "Roboto Mono"), "SFMono-Regular", Consolas, monospace;
  color: var(--text);
  background: var(--bg);
  font-size: var(--ui-size, 16px);
  color-scheme: dark;
}
* { box-sizing: border-box; }
html, body, #app, #root { width: 100%; height: auto; min-height: 100%; margin: 0; }
body { min-height: 100vh; min-height: 100svh; background: var(--bg); color: var(--text); line-height: 1.5; -webkit-tap-highlight-color: transparent; }
button, input, select { font: inherit; color: inherit; }
button { cursor: pointer; }
/* Layered so Wikipedia's own link colors win inside the article. */
@layer base {
  a { color: var(--main); text-underline-offset: .18em; }
}
::selection { background: color-mix(in srgb, var(--main) 42%, transparent); color: var(--text); }
:focus-visible { outline: 2px solid var(--main); outline-offset: 3px; }
.app-shell { width: min(100% - 48px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px), 1120px); min-height: 100vh; min-height: 100svh; margin: 0 auto; display: flex; flex-direction: column; }
.topbar { min-height: 76px; flex-shrink: 0; position: relative; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 22px; padding: calc(15px + env(safe-area-inset-top, 0px)) 0 15px; }
.brand { text-decoration: none; display: inline-flex; align-items: center; gap: 10px; padding: 4px 0; color: var(--text); background: transparent; border: 0; font-size: 24px; letter-spacing: -.04em; white-space: nowrap; }
.logo { width: 40px; height: 24px; }
.topbar nav { flex: 1; display: flex; align-items: center; gap: 4px; }
.nav-button, .footer button, .footer a { display: inline-flex; align-items: center; min-height: 40px; padding: 7px 10px; border: 0; background: transparent; color: var(--sub); text-decoration: none; }
.nav-button:hover, .footer :is(button, a):hover, .nav-button[aria-current="page"], .zen-toggle[aria-pressed="true"] { color: var(--text); }
.account-controls { margin-left: auto; display: flex; align-items: center; gap: 2px; min-width: 0; }
.notification-link { position: relative; padding: 7px; }
.notification-dot { position: absolute; top: 8px; right: 5px; width: 7px; height: 7px; border-radius: 50%; background: var(--main); box-shadow: 0 0 0 2px var(--bg); }
.account-link { min-width: 0; }
.play-area { flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 30px 0 22px; }
.pair-picker { display: flex; flex-direction: column; gap: 25px; width: min(100%, 850px); margin: auto; }
.pair-end { display: grid; grid-template-columns: 76px minmax(0, 1fr); align-items: baseline; gap: 14px; }
.side-label { color: var(--sub); font-size: 19px; }
.title-wrap { min-width: 0; position: relative; }
.title-wrap input { display: block; width: 100%; min-width: 0; padding: 0; border: 0; border-radius: 0; outline: 0; background: transparent; color: var(--text); font-size: clamp(22px, 5.2vw, 52px); line-height: 1.16; }
.title-wrap input::placeholder { color: var(--sub); opacity: .82; }
.title-wrap input.target-input { color: var(--main); }
.byline { min-height: 24px; margin: 6px 0 0; color: var(--sub); font-size: 14px; }
.pair-actions { display: flex; align-items: center; gap: 10px; margin-left: 90px; margin-top: 4px; }
.button { min-height: 40px; padding: 7px 15px; border: 0; border-radius: 6px; background: var(--alt); color: var(--text); text-decoration: none; }
.button:hover { filter: brightness(1.08); }
.button.primary { background: var(--main); color: var(--bg); }
.button.start-button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; }
.arrow-icon { display: inline-block; width: 16px; height: 16px; flex: none; transition: transform .18s ease; }
.arrow-icon.inline-arrow { width: .84em; height: .84em; margin: 0 .28em; vertical-align: -.06em; }
.arrow-icon.title-arrow { width: .82em; height: .82em; margin: 0 .24em; vertical-align: -.08em; }
.arrow-icon.result-card-arrow { width: 1em; height: 1em; margin: 0 .16em; vertical-align: -.1em; }
.arrow-icon.flip-x { transform: scaleX(-1); }
.start-button:hover:not(:disabled) .arrow-icon { transform: translateX(2px); }
.button:disabled { opacity: .55; cursor: wait; }
.plain-button { display: inline-flex; align-items: center; gap: 6px; text-decoration: none; min-height: 40px; padding: 7px 12px; border: 0; background: transparent; color: var(--sub); }
.plain-button:hover { color: var(--text); }
.pair-menu { position: relative; }
.menu-toggle { display: inline-flex; align-items: center; justify-content: center; min-width: 40px; }
.menu-toggle[aria-expanded="true"] { color: var(--text); }
.pair-menu-list { position: absolute; top: calc(100% + 4px); left: 0; z-index: 20; display: flex; flex-direction: column; min-width: 150px; padding: 5px; border: 1px solid color-mix(in srgb, var(--text) 12%, transparent); border-radius: 8px; background: var(--alt); box-shadow: 0 10px 28px rgb(0 0 0 / .22); }
.pair-menu-list :is(button, a) { display: block; font: inherit; text-decoration: none; padding: 8px 10px; border: 0; border-radius: 5px; background: transparent; color: var(--text); text-align: left; }
.pair-menu-list :is(button, a):hover:not(:disabled), .pair-menu-list :is(button, a):focus-visible { background: color-mix(in srgb, var(--text) 8%, transparent); }
.pair-menu-list button:disabled { color: var(--sub); opacity: .6; cursor: default; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.pair-error { color: var(--error); }
.key-hints { display: flex; justify-content: center; gap: 26px; margin: 14px 0 0; color: var(--sub); font-size: 13px; }
kbd { padding: 1px 5px; border-radius: 3px; background: var(--sub); color: var(--bg); font: inherit; font-size: .86em; }
.result-card { width: min(calc(100% - 90px), 760px); margin: 0 0 12px 90px; padding: 16px 18px; border: 1px solid color-mix(in srgb, var(--main) 24%, transparent); border-radius: 12px; background: var(--alt); }
.result-card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.result-card-kicker { color: var(--sub); font-size: 11px; letter-spacing: .12em; text-transform: uppercase; }
.result-card-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.result-card-route { margin: 0; color: var(--text); font-size: clamp(20px, 3vw, 30px); line-height: 1.18; overflow-wrap: anywhere; }
.result-card-route strong { color: var(--text); font-weight: 500; }
.result-card-route em { color: var(--main); font-style: normal; }
.result-card-arrow { color: var(--sub); }
.result-card-stats { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; margin: 8px 0 0; color: var(--sub); font-size: 15px; }
.result-card-stats strong { color: var(--text); font-weight: 500; }
.result-card-stats strong:nth-of-type(2) { color: var(--main); }
.result-card-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; margin-top: 14px; padding-top: 12px; border-top: 1px solid color-mix(in srgb, var(--text) 10%, transparent); }
.result-card-hint { color: var(--sub); font-size: 12px; }
.result-card-copy { min-height: 32px; padding: 4px 10px; border-radius: 6px; background: color-mix(in srgb, var(--main) 14%, transparent); color: var(--main); }
.result-card-copy:hover { background: color-mix(in srgb, var(--main) 24%, transparent); color: var(--main); }
.daily-line { margin: 0 0 18px 90px; color: var(--sub); font-size: 13px; }
.result-actions { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 18px; margin: 0 0 34px 90px; }
.result-actions .plain-button { padding-right: 0; padding-left: 0; }
.route-lookup { display: flex; align-items: center; gap: 12px; margin: 0 0 34px 90px; color: var(--sub); font-size: 13px; }
.route-lookup .plain-button { padding-left: 0; }
.route-graph-wrap { margin: 0 0 26px 90px; }
.route-summary { margin: 0 0 12px; color: var(--sub); }
.route-summary strong { color: var(--text); font-weight: 400; }
.route-scroll { overflow-x: auto; border: 1px solid color-mix(in srgb, var(--text) 12%, transparent); border-radius: 12px; background: var(--alt); }
.route-canvas { position: relative; height: 220px; min-width: 620px; user-select: none; }
.route-canvas > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.route-edge { cursor: pointer; }
.route-scroll.has-selection .route-edge-visible { opacity: .3 !important; }
.route-scroll.has-selection .route-edge-visible.selected { opacity: 1 !important; }
.route-lane-label { position: absolute; left: 10px; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--sub); }
.route-node { position: absolute; transform: translate(-50%, -50%); max-width: 150px; padding: 5px 11px; border-radius: 999px; background: var(--bg); border: 1px solid color-mix(in srgb, var(--text) 28%, transparent); color: var(--text); font-size: 12px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.route-node.shared { border-color: var(--main); color: var(--main); }
.route-legend { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 10px; color: var(--sub); font-size: 12px; }
.route-legend span { display: inline-flex; align-items: center; gap: 7px; }
.route-legend i { display: inline-block; width: 22px; border-top: 3px solid var(--text); }
.route-legend i.sw-optimal { border-color: var(--main); }
.route-legend i.sw-shortcut { border-top-style: dashed; border-color: var(--main); }
.route-inspector { margin-top: 14px; border: 1px solid color-mix(in srgb, var(--text) 12%, transparent); border-radius: 12px; overflow: hidden; background: var(--alt); }
.route-inspector-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 8px 8px 16px; border-bottom: 1px solid color-mix(in srgb, var(--text) 10%, transparent); color: var(--sub); font-size: 13px; }
.route-inspector-body { position: relative; max-height: 340px; overflow: auto; }
.route-inspector-loading { margin: 0; padding: 22px; color: var(--sub); }
.route-inspector-page { padding: 18px 22px 26px; }
.route-foot { margin: 10px 0 0; color: var(--sub); font-size: 12px; }
.route-foot a { color: var(--sub); }
.footer { display: flex; justify-content: space-between; align-items: center; padding: 14px 0 18px; color: var(--sub); font-size: 13px; }
.footer :is(a, button) { padding-left: 0; padding-right: 0; }
.content-page { flex: 1; width: min(100%, 850px); margin: 15px auto 50px; }
.content-page > h1 { margin: 0 0 28px; font-size: 27px; font-weight: 500; border-bottom: 0; }
.content-page > p { max-width: 680px; color: var(--sub); }
.settings-group { margin: 0 0 32px; }
.history-list > h2 { margin: 0 0 12px; padding-bottom: 8px; border-bottom: 1px solid color-mix(in srgb, var(--text) 16%, transparent); font-size: 17px; font-weight: 500; }
.setting-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(250px, 330px); align-items: center; gap: 24px; padding: 14px 0; border-bottom: 1px solid color-mix(in srgb, var(--text) 9%, transparent); }
.setting-row h3 { margin: 0; font-size: 15px; font-weight: 500; }
.setting-row p { margin: 3px 0 0; color: var(--sub); font-size: 13px; }
.setting-control select { width: 100%; min-height: 38px; padding: 6px 10px; border: 0; border-radius: 5px; background: var(--alt); }
.choice-list { display: flex; flex-wrap: wrap; gap: 6px; }
.choice { min-height: 36px; padding: 5px 10px; border: 1px solid transparent; border-radius: 5px; background: var(--alt); color: var(--sub); }
.choice:hover, .choice[aria-pressed="true"] { border-color: color-mix(in srgb, var(--main) 65%, transparent); color: var(--text); }
.account-panel { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 16px 0; border-top: 1px solid color-mix(in srgb, var(--text) 14%, transparent); border-bottom: 1px solid color-mix(in srgb, var(--text) 14%, transparent); }
.account-panel strong { font-weight: 500; }
.account-panel p { margin: 4px 0 0; color: var(--sub); font-size: 13px; }
.stats-list { display: flex; flex-wrap: wrap; gap: 40px; margin: 24px 0 38px; }
.mode-stats { display: flex; flex-wrap: wrap; gap: 6px 28px; margin: -14px 0 30px; color: var(--sub); font-size: 13px; }
.mode-stats p { margin: 0; }
.pb-badge { margin-left: 8px; padding: 1px 7px; border: 1px solid color-mix(in srgb, var(--main) 55%, transparent); border-radius: 999px; color: var(--main); font-size: 11px; }
.pb-badge.legacy { border-style: dashed; border-color: color-mix(in srgb, var(--sub) 60%, transparent); color: var(--sub); }
.stats-list div { min-width: 100px; }
.stats-list dt { color: var(--sub); font-size: 13px; }
.stats-list dd { margin: 3px 0 0; color: var(--main); font-size: 24px; }
.history-list { margin-bottom: 24px; }
.history-row { display: grid; grid-template-columns: minmax(0, 1fr) 90px 90px; gap: 12px; padding: 10px 0; border-bottom: 1px solid color-mix(in srgb, var(--text) 8%, transparent); font-size: 13px; }
.history-row span:nth-child(n+2) { color: var(--sub); text-align: right; }
a.history-row { color: inherit; text-decoration: none; }
button.history-row { width: 100%; padding-left: 0; padding-right: 0; border-top: 0; border-left: 0; border-right: 0; background: none; color: inherit; font-family: inherit; text-align: left; cursor: pointer; }
.history-row.selected > span:first-child { color: var(--main); }
.history-row .row-arrow { justify-self: end; align-self: center; color: var(--sub); }
.history-row:hover .row-arrow { color: var(--text); }
.run-detail-trail small { color: var(--sub); font-size: 11px; }
.history-row:hover > span:first-child { color: var(--main); }
.leaderboard { margin: 0 0 26px; }
.play-area .leaderboard { margin-left: 90px; }
.leaderboard h3 { margin: 0 0 10px; font-size: 15px; font-weight: 500; }
.leaderboard ol { margin: 0; padding: 0; list-style: none; max-width: 560px; }
.leaderboard-empty, .leaderboard-mine, .leaderboard-note { color: var(--sub); font-size: 13px; }
.leaderboard-mine { color: var(--main); }
.run-detail { margin: 0 0 28px; padding: 16px 0 4px; border-top: 1px solid color-mix(in srgb, var(--text) 14%, transparent); }
.run-detail-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.run-detail-head strong { font-weight: 500; }
.run-detail-head p { margin: 4px 0 0; color: var(--sub); font-size: 13px; }
.run-detail-result { margin: 14px 0 0; font-size: 14px; }
.run-detail-result em { color: var(--main); font-style: normal; }
.run-detail-trail { display: flex; flex-wrap: wrap; gap: 6px 10px; margin: 10px 0 18px; padding: 0; list-style: none; color: var(--sub); font-size: 13px; }
.run-detail-trail li span { margin-right: 10px; color: var(--main); }
.danger { color: var(--error); padding-left: 0; }
.toast { position: fixed; z-index: 30; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 9px; max-width: min(92vw, 520px); padding: 11px 18px 11px 14px; transform: translateX(-50%); background: color-mix(in srgb, var(--alt) 90%, transparent); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); border: 1px solid color-mix(in srgb, var(--text) 14%, transparent); border-radius: 12px; box-shadow: 0 12px 32px rgb(0 0 0 / .35), 0 2px 8px rgb(0 0 0 / .25); color: var(--text); font-size: 14px; line-height: 1.35; animation: toast-in .38s cubic-bezier(.21, 1.02, .73, 1) both; }
.toast svg { flex-shrink: 0; color: var(--main); }
.toast-leaving { animation: toast-out .25s ease-in both; }
@keyframes toast-in { from { opacity: 0; transform: translate(-50%, 14px) scale(.95); filter: blur(3px); } }
@keyframes toast-out { to { opacity: 0; transform: translate(-50%, 10px) scale(.96); filter: blur(2px); } }
.run-screen { position: fixed; inset: 0; height: 100vh; height: 100dvh; display: flex; flex-direction: column; background: var(--bg); }
.run-bar { min-height: 56px; flex-shrink: 0; display: flex; align-items: center; gap: 22px; padding: calc(5px + var(--top-inset, 0px)) max(22px, env(safe-area-inset-right, 0px)) 5px max(22px, env(safe-area-inset-left, 0px)); background: var(--bg); }
.run-target { flex: 1; min-width: 0; overflow: hidden; color: var(--sub); text-overflow: ellipsis; white-space: nowrap; }
.run-target strong { color: var(--text); font-weight: 400; }
.run-count { white-space: nowrap; }
.run-clock { color: var(--main); font-size: 23px; font-variant-numeric: tabular-nums; }
.article-scroll { flex: 1; min-height: 0; overflow-y: auto; background: var(--bg); outline: 0; }
.wiki-page { width: 100%; margin: 0; padding: 24px max(20px, calc((100% - var(--article-width,960px)) / 2)) 64px; background: var(--w-bg,#fff); color: var(--w-text,#202122); font-family: var(--article-font,sans-serif); font-size: var(--article-size,16px); --font-size-medium: var(--article-size,16px); --line-height-content: var(--article-line,1.625); }
/* Vector lays the title and page tools out in a grid for its own sidebar chrome. This app shows
   the article on its own, so the article column fills the page and everything inside keeps
   Vector's own styles. */
.wiki-page .mw-body { display: block; }
.wiki-body { display: flow-root; }
.wiki-body a[data-article] { color: var(--w-link,#36c); cursor: pointer; }
.wiki-body a[data-article]:hover { text-decoration: underline; }
.wiki-body a[data-target="true"] { border-radius: 2px; padding-inline: .18em; background: var(--main); color: var(--bg) !important; }
.wiki-body a:not([href]) { color: inherit; cursor: default; }
.wiki-body .mw-editsection { display: none !important; }
.article-credit { margin-top: 34px; color: var(--w-sub,var(--sub)); font-size: 13px; }
.loading-state { padding: 30vh 24px; color: var(--sub); text-align: center; }
.bare-shell { width: 100%; }
.zen-area { min-height: 100vh; min-height: 100svh; width: min(100% - 40px, 720px); margin: 0 auto; align-items: center; justify-content: center; gap: 14px; padding: calc(56px + env(safe-area-inset-top, 0px)) 0 56px; }
.zen-area .pair-picker { width: 100%; gap: 42px; }
.zen-area .result-card { width: 100%; margin: 0 0 14px; }
.zen-area .daily-line { width: 100%; margin: 0 0 18px; }
.zen-area .result-actions { width: 100%; margin: 0 0 24px; }
.zen-area .route-graph-wrap, .zen-area .route-lookup, .zen-area .leaderboard { width: 100%; margin: 0 0 24px; }
.zen-area .key-hints { margin: 16px 0 0; width: 100%; justify-content: flex-start; }
.zen-label { position: fixed; z-index: 2; top: calc(12px + var(--top-inset, 0px)); left: 50%; padding: 5px 12px; transform: translateX(-50%); border: 0; background: transparent; color: var(--main); }
@media (max-width: 680px) {
  .topbar { min-height: 64px; gap: 4px 12px; }
  .topbar nav { order: 3; flex: 0 0 100%; gap: 2px; overflow-x: auto; }
  .nav-button { padding: 6px 8px; font-size: 13px; white-space: nowrap; }
}
@media (max-width: 620px) {
  .app-shell { width: calc(100% - 32px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)); }
  .brand { gap: 6px; font-size: 19px; }
  .logo { width: 32px; }
  .account-link { max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pair-end { grid-template-columns: 44px minmax(0, 1fr); gap: 8px; }
  .side-label { font-size: 15px; }
  .pair-actions { margin-left: 52px; }
  .key-hints { flex-wrap: wrap; gap: 10px 17px; }
  .result-card { width: calc(100% - 52px); margin-left: 52px; padding: 14px; }
  .daily-line, .result-actions, .route-graph-wrap, .route-lookup { margin-left: 52px; }
  .play-area:not(.zen-area) .leaderboard { margin-left: 52px; }
  .setting-row { grid-template-columns: 1fr; gap: 10px; }
  .account-panel { align-items: flex-start; flex-direction: column; }
  .run-bar { gap: 10px; padding-inline: max(12px, env(safe-area-inset-left, 0px)) max(12px, env(safe-area-inset-right, 0px)); }
  .run-count { font-size: 13px; }
  .run-clock { font-size: 19px; }
  .wiki-page { padding-inline: 15px; }
  .history-row { grid-template-columns: minmax(0, 1fr) 56px 56px; gap: 5px; font-size: 11px; }
}
html[data-scheme="light"] { color-scheme: light; }

/* Settings retain the compact, searchable layout from the previous app. */
.settings-page { display:flex; flex:1; flex-direction:column; gap:34px; width:min(100%, 960px); margin:0 auto; padding:22px 0 42px; }
.settings-page > h1 { margin:0; padding-bottom:12px; border-bottom:1px solid color-mix(in srgb,var(--text) 18%,transparent); color:var(--text); font-size:27px; font-weight:500; }
.settings-search { display:flex; align-items:center; gap:12px; min-height:48px; padding:4px 14px; border:1px solid color-mix(in srgb,var(--text) 16%,transparent); border-radius:6px; background:var(--alt); color:var(--sub); }
.settings-search > span { font-size:22px; }
.settings-search input { width:100%; min-width:0; border:0; outline:0; background:transparent; color:var(--text); }
.settings-nav { display:flex; flex-wrap:wrap; justify-content:center; gap:4px 10px; margin-top:-25px; }
.settings-nav a { padding:4px 6px; color:var(--sub); font-size:13px; text-decoration:none; }
.settings-nav a:hover { color:var(--text); }
.settings-group { display:flex; flex-direction:column; gap:28px; scroll-margin-top:20px; }
.settings-group > h2 { margin:0 0 -12px; color:var(--main); font-size:24px; font-weight:400; border-bottom:0; }
.setting-row { display:grid; grid-template-columns:minmax(0,1fr) minmax(280px, 1fr); align-items:center; gap:22px 38px; }
.setting-copy h3 { margin:0; color:var(--sub); font-size:15px; font-weight:400; }
.setting-copy p { max-width:56ch; margin:4px 0 0; color:var(--sub); font-size:13px; line-height:1.55; }
.setting-control { min-width:0; }
.setting-row-full { grid-template-columns:1fr; gap:12px; }
.setting-row-theme { padding-top:0; }
.setting-row-theme > .setting-copy { display:none; }
.choice-list { display:flex; flex-wrap:wrap; gap:8px; }
.choice { min-width:62px; min-height:38px; flex:1; padding:6px 11px; border:0; border-radius:6px; background:var(--alt); color:var(--sub); transition:background-color .12s,color .12s; }
.choice:hover { color:var(--text); }
.choice[aria-pressed="true"] { background:var(--main); color:var(--bg); }
.setting-control select { width:100%; min-height:40px; padding:7px 11px; border:0; border-radius:6px; background:var(--alt); color:var(--text); }
.range-control { display:flex; align-items:center; gap:16px; }
.range-control input { min-width:0; flex:1; accent-color:var(--main); }
.range-control output { width:58px; color:var(--text); text-align:right; font-variant-numeric:tabular-nums; }
.theme-groups { display:flex; flex-direction:column; gap:16px; }
.theme-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; }
.theme-option { display:flex; min-width:0; min-height:42px; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; border:1px solid transparent; border-radius:6px; text-align:left; }
.theme-option[aria-pressed="true"] { border-color:var(--main); }
.theme-option > span:first-child { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.theme-colors { display:flex; flex-shrink:0; gap:4px; }
.theme-colors i { width:10px; height:10px; border-radius:2px; }
.custom-theme-option { grid-column:span 2; background:var(--alt); color:var(--text); }
.font-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; }
.font-option { min-height:40px; padding:6px 8px; overflow:hidden; border:0; border-radius:6px; background:var(--alt); color:var(--sub); text-overflow:ellipsis; white-space:nowrap; }
.font-option:hover { color:var(--text); }
.font-option[aria-pressed="true"] { background:var(--main); color:var(--bg); }
.color-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; }
.color-grid label { display:flex; min-height:44px; align-items:center; justify-content:space-between; gap:8px; padding:6px 10px; border-radius:6px; background:var(--alt); color:var(--text); font-size:13px; }
.color-grid input { width:38px; height:28px; padding:0; border:0; background:transparent; }
.article-setting { display:flex; gap:8px; }
.article-setting input { width:100%; min-width:0; min-height:40px; padding:7px 11px; border:0; border-radius:6px; background:var(--alt); color:var(--text); }
.settings-action { min-height:38px; padding:6px 12px; border:0; border-radius:6px; background:var(--alt); color:var(--text); }
.settings-action:hover { background:color-mix(in srgb,var(--text) 12%,var(--alt)); }
.settings-action.destructive { color:var(--error); }
.data-buttons { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.article-search { position:relative; flex:1; min-width:0; }
.article-search-list { position:absolute; z-index:12; top:calc(100% + 4px); left:0; right:0; max-height:420px; overflow:auto; margin:0; padding:4px 0; list-style:none; border:1px solid color-mix(in srgb,var(--text) 14%,transparent); border-radius:6px; background:var(--alt); box-shadow:0 8px 24px color-mix(in srgb,#000 25%,transparent); font-size:15px; line-height:1.3; }
.title-wrap .article-search-list { right:auto; width:min(100%,520px); }
.article-search-list li { display:flex; align-items:center; gap:12px; min-height:56px; padding:6px 10px; cursor:pointer; }
.article-search-list li.active { background:color-mix(in srgb,var(--main) 18%,var(--alt)); }
.article-search-text { display:flex; flex:1; min-width:0; flex-direction:column; gap:2px; }
.article-search-title { overflow:hidden; color:var(--text); text-overflow:ellipsis; white-space:nowrap; }
.article-search-desc { overflow:hidden; color:var(--sub); font-size:12px; text-overflow:ellipsis; white-space:nowrap; }
.article-search-thumb { display:flex; flex-shrink:0; width:44px; height:44px; align-items:center; justify-content:center; overflow:hidden; border-radius:4px; background:color-mix(in srgb,var(--text) 8%,transparent); }
.article-search-thumb img { width:100%; height:100%; object-fit:cover; }
.banned-list { display:flex; flex-wrap:wrap; gap:6px; margin:8px 0 0; padding:0; list-style:none; }
.settings-empty { color:var(--sub); text-align:center; }
.settings-page h1,.settings-page h2,.settings-page h3,.content-page h1,.content-page h2,.content-page h3 { color:var(--text); }
.settings-group > h2 { color:var(--main); }
.article-stage { position:relative; display:flex; flex:1; min-height:0; }
.contents-sidebar { display:none; }
.contents-sidebar.contents-open { position:absolute; z-index:3; inset:0 0 0 auto; display:block; width:min(300px,85vw); overflow:auto; padding:12px; border-left:1px solid color-mix(in srgb,var(--text) 14%,transparent); background:var(--bg); }
.contents-sidebar nav { display:flex; flex-direction:column; }
.contents-sidebar nav button,.contents-close { padding:7px 9px; border:0; background:transparent; color:var(--sub); text-align:left; }
.contents-sidebar nav button:hover,.contents-close:hover { color:var(--text); }
.contents-sidebar nav .nested-section { padding-left:24px; }
.contents-toggle { min-height:36px; padding:5px 10px; border:0; background:transparent; color:var(--sub); }
.contents-close { display:block; margin-left:auto; }
.run-info { display:flex; min-width:0; flex:1; align-items:baseline; gap:14px; }
.target-hint { overflow:hidden; color:var(--sub); font-size:13px; text-overflow:ellipsis; white-space:nowrap; }
.run-trail { display:flex; max-width:40vw; gap:8px; overflow:auto; margin:0; padding:0; color:var(--sub); font-size:12px; list-style:none; white-space:nowrap; }
.run-trail li { display:flex; align-items:center; gap:7px; }
.run-trail .trail-arrow { width:12px; height:12px; flex:none; }
.run-trail .trail-current { color:var(--text); }
.run-quit { min-height:36px; padding:5px 9px; border:0; background:transparent; color:var(--sub); }
.run-quit:hover { color:var(--text); }
.run-bar-bottom { order:2; padding-top:5px; padding-bottom:calc(5px + env(safe-area-inset-bottom, 0px)); }
.wiki-page { --w-bg:#fff; --w-text:#202122; --w-sub:#54595d; --w-link:#36c; }
html[data-article="theme"][data-article-scheme="light"] .wiki-page { --w-bg:#fff; --w-text:#202122; --w-sub:#54595d; --w-link:#36c; }
html[data-article="theme"][data-article-scheme="dark"] .wiki-page { --w-bg:#101418; --w-text:#eaecf0; --w-sub:#a2a9b1; --w-link:#88a3e8; }
html[data-article="light"] .wiki-page { --w-bg:#fff; --w-text:#202122; --w-sub:#54595d; --w-link:#36c; }
html[data-article="dark"] .wiki-page { --w-bg:#101418; --w-text:#eaecf0; --w-sub:#a2a9b1; --w-link:#88a3e8; }
html[data-article="theme"][data-article-scheme="light"] .article-scroll,html[data-article="light"] .article-scroll { background:#fff; }
html[data-article="theme"][data-article-scheme="dark"] .article-scroll,html[data-article="dark"] .article-scroll { background:#101418; }
html[data-article="page"][data-article-scheme="light"] .wiki-page { --w-text:#202122; --w-sub:#54595d; --w-link:#36c; }
html[data-article="page"][data-article-scheme="dark"] .wiki-page { --w-text:#eaecf0; --w-sub:#a2a9b1; --w-link:#88a3e8; }
html[data-article="page"] .wiki-page { --w-bg:var(--bg); }
html[data-article="page"] .article-scroll { background:var(--bg); }
.wiki-body a[data-article] { color:var(--w-link,var(--main)); }
html[data-underline="always"] .wiki-body a[data-article] { text-decoration:underline; }
html[data-underline="hover"] .wiki-body a[data-article]:hover { text-decoration:underline; }
html[data-underline="off"] .wiki-body a[data-article]:hover { text-decoration:none; }
.wiki-body a[data-banned="true"] { color:var(--sub)!important; cursor:not-allowed; text-decoration:line-through!important; }
html[data-images="blur"] .wiki-body :is(figure,.gallery,.infobox,.thumb,.tmulti) img { filter:blur(18px); clip-path:inset(0); }
html[data-images="blur"] .wiki-body :is(figure,.gallery,.infobox,.thumb,.tmulti):hover img { filter:none; }
html[data-images="hide"] .wiki-body :is(figure,.gallery,.infobox-image,.thumb,.tmulti,video,audio) { display:none!important; }
html[data-infobox="false"] .wiki-body .infobox,html[data-navboxes="false"] .wiki-body :is(.navbox,.navbox-styles),html[data-references="false"] .wiki-body :is(sup.reference,.reflist,.references,.refbegin,.mw-references-wrap) { display:none!important; }
html[data-motion="false"] *,html[data-motion="false"] *::after { animation-duration:0s!important; transition-duration:0s!important; }
.app-shell > :is(.settings-page,.content-page) :is(h1,h2,h3,h4) { color:var(--text); }
@media (min-width:1100px) { .contents-sidebar { display:block; flex:0 0 220px; order:0; overflow:auto; padding:14px 10px; } .contents-close { display:none; } .contents-sidebar nav { position:sticky; top:12px; } }
@media (max-width:900px) { .settings-page { width:100%; } .theme-grid { grid-template-columns:repeat(3,minmax(0,1fr)); } .font-grid { grid-template-columns:repeat(3,minmax(0,1fr)); } }
@media (max-width:620px) { .settings-page { gap:25px; padding-top:16px; } .settings-nav { justify-content:flex-start; margin-top:-16px; } .settings-group { gap:25px; } .setting-row { grid-template-columns:1fr; gap:10px; } .theme-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } .font-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } .color-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } .run-bar { flex-wrap:wrap; min-height:52px; gap:6px 12px; padding-top:calc(5px + var(--top-inset, 0px)); padding-bottom:5px; } .run-bar-bottom { padding-top:5px; padding-bottom:calc(5px + env(safe-area-inset-bottom, 0px)); } .run-info { flex-basis:60%; } .target-hint { display:none; } .run-trail { order:5; max-width:100%; width:100%; } .run-clock { font-size:18px; } }

/* Dashboard pages: pair, run, leaderboards, account. */
.content-page.dash { width: min(100%, 1040px); }
.page-head { margin: 0 0 30px; }
.crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 12px; color: var(--sub); font-size: 13px; }
.crumbs a { color: var(--sub); text-decoration: none; }
.crumbs a:hover { color: var(--text); }
.crumbs a:last-child { color: var(--text); pointer-events: none; }
.crumbs span { opacity: .45; }
.app-shell > .content-page .page-head h1 { margin: 0; padding: 0; border: 0; font-family: inherit; font-size: clamp(28px, 4.4vw, 42px); font-weight: 500; line-height: 1.12; letter-spacing: -.02em; overflow-wrap: anywhere; }
.page-head h1 .title-arrow { color: var(--sub); font-weight: 400; }
.page-head h1 em { color: var(--main); font-style: normal; }
.page-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin: 10px 0 0; color: var(--sub); font-size: 14px; }
.page-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 20px; }
.chip { display: inline-flex; align-items: center; padding: 2px 10px; border-radius: 999px; background: color-mix(in srgb, var(--main) 15%, transparent); color: var(--main); font-size: 12px; }
.chip-warn { background: color-mix(in srgb, var(--error) 15%, transparent); color: var(--error); }
.dash-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 0 28px; align-items: start; }
.dash-grid[hidden] { display: none; }
.dash-col { min-width: 0; }
.section { min-width: 0; margin: 0 0 30px; }
.section-head { min-height: 28px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 14px; margin: 0 0 10px; }
.app-shell > .content-page .section-head h2 { margin: 0; padding: 0; border: 0; color: var(--main); font-size: 15px; font-weight: 500; }
.section-aside { color: var(--sub); font-size: 12px; }
.section-aside a { color: var(--sub); }
.section-aside a:hover { color: var(--text); }
.panel { padding: 16px 18px; border-radius: 10px; background: var(--alt); }
.panel > :first-child { margin-top: 0; }
.panel > :last-child { margin-bottom: 0; }
dl.panel { margin-top: 0; }
.panel .leaderboard-empty, .panel .leaderboard-note, .panel .leaderboard-mine { margin: 0; }
.panel .lb-table + p { margin-top: 12px; }
.panel-link { display: inline-block; margin-top: 12px; color: var(--sub); font-size: 13px; }
.panel-more { margin-top: 6px; padding-left: 0; font-size: 13px; }
.panel .settings-action { margin-top: 12px; background: color-mix(in srgb, var(--text) 8%, var(--alt)); }
.stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 18px 22px; }
.stat-grid > div { min-width: 0; }
.stat-grid dt, .fact-list dt { font-weight: 400; }
.stat-grid dt { color: var(--sub); font-size: 12px; }
.stat-grid dd { margin: 3px 0 0; overflow: hidden; color: var(--text); font-size: 24px; line-height: 1.15; text-overflow: ellipsis; white-space: nowrap; }
.stat-grid .stat-hero dd { color: var(--main); font-size: 32px; }
.stat-grid dd small { color: var(--sub); font-size: 12px; }
.stat-strip { margin-bottom: 30px; }
.stat-grid-tight { margin: 0 0 14px; padding-bottom: 16px; border-bottom: 1px solid color-mix(in srgb, var(--text) 9%, transparent); }
.stat-grid-tight .stat-hero dd { font-size: 28px; }
.lb-table { margin: 0; padding: 0; list-style: none; }
.lb-table li { display: grid; grid-template-columns: 1.8em minmax(0, 1fr) auto 5.4em; align-items: baseline; gap: 12px; padding: 7px 0; border-bottom: 1px solid color-mix(in srgb, var(--text) 8%, transparent); font-size: 13px; }
.lb-rank, .lb-clicks { color: var(--sub); }
.lb-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lb-time, .lb-clicks { text-align: right; font-variant-numeric: tabular-nums; }
.lb-table li.lb-mine, .lb-table li.lb-mine :is(.lb-rank, .lb-clicks) { color: var(--main); }
.leaderboard .lb-table { max-width: 560px; }
.panel .lb-table li { margin: 0 -10px; padding: 8px 10px; border: 0; border-radius: 6px; }
.panel .lb-table li:nth-child(odd) { background: color-mix(in srgb, var(--text) 4%, transparent); }
.panel .lb-table li.lb-mine { background: color-mix(in srgb, var(--main) 13%, transparent); }
.panel .history-row { margin: 0 -10px; padding: 9px 10px; border: 0; border-radius: 6px; }
.panel .history-row:hover { background: color-mix(in srgb, var(--text) 6%, transparent); }
.stat-grid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.dash .danger { font-size: 13px; }
.fact-list { margin-bottom: 0; }
.fact-list > div { display: flex; justify-content: space-between; gap: 16px; padding: 9px 0; border-bottom: 1px solid color-mix(in srgb, var(--text) 8%, transparent); font-size: 13px; }
.fact-list > div:first-child { padding-top: 0; }
.fact-list > div:last-child { padding-bottom: 0; border-bottom: 0; }
.fact-list dt { color: var(--sub); }
.fact-list dd { margin: 0; color: var(--text); font-variant-numeric: tabular-nums; text-align: right; }
.fact-loading { color: var(--sub); }
.article-ends { display: grid; gap: 14px; }
.article-ends > div { min-width: 0; }
.end-label { display: block; color: var(--sub); font-size: 12px; }
.article-ends a { color: var(--text); font-size: 18px; text-decoration: none; overflow-wrap: anywhere; }
.article-ends a.end-target { color: var(--main); }
.article-ends a:hover { text-decoration: underline; }
.article-ends p { margin: 2px 0 0; color: var(--sub); font-size: 13px; }
.step-list { margin: 0; list-style: none; }
.step-list li { position: relative; display: grid; grid-template-columns: 3.2em minmax(0, 1fr) auto 4.6em; align-items: baseline; gap: 10px; padding: 8px 0; font-size: 14px; }
.step-list li + li { border-top: 1px solid color-mix(in srgb, var(--text) 8%, transparent); }
.step-list li:first-child { padding-top: 0; }
.step-list li:last-child { padding-bottom: 0; }
.step-n { color: var(--sub); font-size: 12px; font-variant-numeric: tabular-nums; }
.step-title { overflow-wrap: anywhere; }
.step-split { color: var(--sub); font-size: 12px; font-variant-numeric: tabular-nums; text-align: right; }
.step-at { color: var(--text); font-size: 13px; font-variant-numeric: tabular-nums; text-align: right; }
.step-list .step-end .step-title, .step-list .step-end .step-at { color: var(--main); }
.step-list-compact { margin: 0; padding: 0; }
.step-list-compact li { grid-template-columns: 3.2em minmax(0, 1fr); font-size: 13px; }
.route-count { display: flex; align-items: baseline; gap: 10px; margin: 0 0 12px; }
.route-count strong { color: var(--main); font-size: 26px; font-weight: 400; }
.route-count span { color: var(--sub); font-size: 13px; }
.panel .route-graph-wrap, .panel .route-lookup { margin: 0; }
.day-nav { display: inline-flex; align-items: center; gap: 4px; }
.day-step { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 6px; color: var(--sub); text-decoration: none; font-size: 14px; }
.day-step .day-arrow { width: 15px; height: 15px; }
.day-step:hover { background: var(--alt); color: var(--text); }
.day-step-off { opacity: .3; }
.day-step-off:hover { background: none; color: var(--sub); }
.day-label { min-width: 96px; color: var(--text); font-size: 13px; text-align: center; }
.daily-pair-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 18px; margin: 0 0 14px; padding-bottom: 14px; border-bottom: 1px solid color-mix(in srgb, var(--text) 9%, transparent); }
.daily-pair-info { display: flex; flex: 1 1 240px; min-width: 0; flex-direction: column; gap: 2px; }
.daily-pair-title { color: var(--text); font-size: 20px; text-decoration: none; overflow-wrap: anywhere; }
.daily-pair-title:hover .title-arrow { color: var(--main); }
.daily-pair-title .title-arrow { color: var(--sub); }
.daily-pair-title em { color: var(--main); font-style: normal; }
.daily-pair-sub { color: var(--sub); font-size: 12px; }
.daily-play { flex: none; margin-top: 0; }
.daily-pair-card-standalone { margin: 0; padding: 0; border: 0; }
.daily-board-play { min-height: 0; padding: 0; border: 0; background: transparent; color: var(--main); font: inherit; cursor: pointer; }
.daily-board-play:hover { text-decoration: underline; }
.daily-archive { display: flex; flex-direction: column; gap: 10px; }
.cal-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.cal-month { color: var(--text); font-size: 13px; }
.cal-nav { padding: 0; border: 0; background: transparent; font: inherit; cursor: pointer; }
.cal-nav:disabled { opacity: .3; cursor: default; }
.cal-weekdays, .cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.cal-weekdays { color: var(--sub); font-size: 10px; letter-spacing: .04em; text-align: center; }
.cal-day { position: relative; display: flex; align-items: center; justify-content: center; min-height: 34px; border-radius: 6px; color: var(--sub); font-size: 12px; font-variant-numeric: tabular-nums; text-decoration: none; }
a.cal-day:hover { background: color-mix(in srgb, var(--text) 8%, transparent); color: var(--text); }
.cal-day.cal-today { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--sub) 45%, transparent); color: var(--text); }
.cal-day.cal-selected { background: color-mix(in srgb, var(--main) 18%, transparent); color: var(--main); }
.cal-day.cal-selected.cal-today { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--main) 60%, transparent); color: var(--main); }
.cal-day.cal-off, .cal-pad { color: color-mix(in srgb, var(--sub) 45%, transparent); }
.cal-day.cal-off { cursor: default; }
.cal-dot { position: absolute; bottom: 4px; width: 4px; height: 4px; border-radius: 50%; background: var(--main); }
.daily-archive-note { margin: 0; color: var(--sub); font-size: 12px; line-height: 1.45; }
.pair-error { margin: 0; color: var(--error); }
.lb-pair-picker { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; margin: 0 0 12px; }
.lb-pair-picker-field { display: flex; flex: 1 1 170px; min-width: 0; flex-direction: column; gap: 4px; }
.lb-pair-picker-field > span { color: var(--sub); font-size: 12px; }
.lb-pair-picker input { width: 100%; min-width: 0; min-height: 40px; padding: 7px 11px; border: 0; border-radius: 6px; background: var(--alt); color: var(--text); }
.lb-pair-picker-arrow { display: inline-flex; align-items: center; padding-bottom: 10px; color: var(--sub); }
.lb-pair-picker .settings-action { min-height: 40px; margin-top: 0; }
.lb-pair-picker + .pair-error { margin: 0 0 10px; }
.pair-board { margin-top: 14px; padding-top: 14px; border-top: 1px solid color-mix(in srgb, var(--text) 9%, transparent); }
.about-page .page-head { margin-bottom: 24px; }
.about-page .section { margin-bottom: 24px; }
.about-copy { color: var(--sub); font-size: 14px; line-height: 1.6; }
.about-copy p { max-width: 70ch; margin: 0 0 12px; }
.about-copy p:last-child { margin-bottom: 0; }
.about-copy strong { color: var(--text); font-weight: 500; }
.about-copy ul { max-width: 70ch; margin: 0 0 12px; padding-left: 18px; }
.about-copy li { margin: 0 0 6px; }
.about-list { margin: 0 0 14px; }
.about-list > div { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 4px 16px; padding: 10px 0; border-bottom: 1px solid color-mix(in srgb, var(--text) 8%, transparent); }
.about-list > div:first-child { padding-top: 0; }
.about-list > div:last-child { border-bottom: 0; }
.about-list dt { color: var(--main); font-size: 13px; }
.about-list dd { margin: 0; }
.about-links { display: flex; flex-wrap: wrap; gap: 8px 20px; font-size: 14px; }
@media (max-width: 620px) { .about-list > div { grid-template-columns: 1fr; gap: 2px; } }
@media (max-width: 860px) { .dash-grid { grid-template-columns: 1fr; } }
@media (max-width: 620px) {
  .panel { padding: 14px; }
  .stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
  .stat-grid .stat-hero dd { font-size: 26px; }
  .step-list li { grid-template-columns: 2.6em minmax(0, 1fr) auto; }
  .step-list .step-split { display: none; }
  .lb-table li { grid-template-columns: 1.6em minmax(0, 1fr) auto; }
  .lb-clicks { display: none; }
}
.shortcut-list { display: grid; gap: 2px; margin: 0; }
.shortcut-list > div { display: grid; grid-template-columns: 150px minmax(0, 1fr); align-items: baseline; gap: 14px; padding: 8px 12px; border-radius: 6px; background: var(--alt); font-size: 13px; }
.shortcut-list dt { display: flex; align-items: center; gap: 5px; }
.shortcut-plus { color: var(--sub); }
.shortcut-list dd { margin: 0; color: var(--sub); }
@media (max-width: 620px) { .shortcut-list > div { grid-template-columns: 1fr; gap: 4px; } }
.mode-switch { position: relative; isolation: isolate; display: inline-grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 3px; border-radius: 8px; background: var(--alt); }
.mode-switch-thumb { position: absolute; z-index: 0; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / 3); border-radius: 6px; background: color-mix(in srgb, var(--main) 18%, transparent); pointer-events: none; transform: translateX(calc(var(--mode-index, 0) * 100%)); transition: transform .24s cubic-bezier(.22, .8, .25, 1), background-color .2s ease; }
.mode-switch button { position: relative; z-index: 1; min-height: 30px; padding: 4px 12px; border: 0; border-radius: 6px; background: transparent; color: var(--sub); font-size: 13px; transition: color .18s ease; }
.mode-switch button:hover { color: var(--text); }
.mode-switch button[aria-pressed="true"] { color: var(--main); }
.page-actions .mode-switch { margin-left: auto; }
.leaderboard-controls { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-left: auto; }
.page-actions .leaderboard-controls .mode-switch { margin-left: 0; }
.daily-toggle { min-height: 36px; padding: 4px 14px; border: 0; border-radius: 8px; background: var(--alt); color: var(--sub); font-size: 13px; cursor: pointer; }
.daily-toggle:hover { color: var(--text); }
.daily-toggle[aria-pressed="true"] { background: color-mix(in srgb, var(--main) 18%, transparent); color: var(--main); }
.play-mode-bar { margin: 0 0 6px 90px; }
/* Link words drawn from data-t so find in page can't match them (hideLinkText in index.tsx). */
.nf::before { content: attr(data-t); }
/* Chrome lets pages style its find highlights: during a guarded run they're invisible. Kept in their own rules so a
   browser that doesn't know the pseudo-element drops only these. */
html[data-find-guard] *::search-text { background-color: transparent; color: inherit; }
html[data-find-guard] *::search-text:current { background-color: transparent; color: inherit; }
/* Find guard: while the page lacks focus, nothing in the run is visible, so a browser find bar matches nothing. */
html[data-find-shield] .article-stage > :not(.find-shield) { visibility:hidden; }
.find-shield { position:absolute; inset:0; z-index:5; display:grid; place-content:center; gap:8px; max-width:440px; margin:auto; padding:24px; text-align:center; color:var(--sub); font-size:14px; line-height:1.5; }
.find-shield strong { color:var(--main); font-size:18px; font-weight:400; }
.link-list-count { margin: 0 0 14px; color: var(--w-sub, var(--sub)); font-size: .9em; }
.link-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 2px 18px; margin: 0; padding: 0; list-style: none; }
.link-list li { margin: 0; padding: 0; }
.link-list a { display: block; padding: 4px 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-decoration: none; }
.link-list a[data-target="true"] { font-weight: 700; }
@media (max-width: 620px) { .play-mode-bar { margin-left: 52px; } .page-actions .mode-switch { margin-left: 0; } .leaderboard-controls { margin-left: 0; } .link-list { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); } }
/* Standalone result page. */
.content-page.result-page { width: min(100%, 760px); }
.result-page .result-card { width: 100%; margin: 0 0 14px; }
.result-page .result-actions { margin: 0 0 22px; }
.result-ranking { display: inline-flex; vertical-align: middle; position: relative; max-width: 100%; margin-left: 8px; }
.verification-badge { gap: 7px; min-height: 28px; padding: 3px 10px; border: 1px solid currentColor; line-height: 1.3; }
.verification-badge-neutral { color: var(--text); background: var(--alt); border-color: var(--sub); }
.verification-badge-warning { color: var(--error); background: color-mix(in srgb, var(--error) 12%, var(--bg)); }
.verification-info { display: inline-grid; place-items: center; width: 13px; height: 13px; border: 1px solid currentColor; border-radius: 50%; font: 700 9px/1 sans-serif; }
.verification-tooltip { position: absolute; z-index: 5; inset-block-start: 100%; inset-inline-start: 0; width: max-content; max-width: min(22rem, calc(100vw - 48px)); padding-top: 6px; }
.verification-tooltip-content { display: block; padding: 9px 12px; border: 1px solid var(--sub); border-radius: 6px; background: var(--alt); color: var(--text); font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; box-shadow: 0 4px 12px #0004; }
.result-page .daily-line { margin: 0 0 18px; }
.result-page .route-lookup, .result-page .route-graph-wrap, .result-page .leaderboard { margin-left: 0; }
`;
