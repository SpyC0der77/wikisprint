export const styles = `@layer theme, base, wikipedia, components;
@import url("https://en.wikipedia.org/w/load.php?lang=en&modules=mediawiki.skinning.content|mediawiki.skinning.interface|mediawiki.page.gallery.styles|ext.cite.styles|ext.math.styles|ext.pygments|site.styles&only=styles&skin=vector") layer(wikipedia);

:root {
  --bg: #2b2c2e;
  --alt: #232426;
  --sub: #85878c;
  --text: #dcd8cc;
  --main: #f0b43c;
  --error: #e0605e;
  font-family: "Roboto Mono", "SFMono-Regular", Consolas, monospace;
  color: var(--text);
  background: var(--bg);
  font-size: 16px;
  color-scheme: dark;
}
* { box-sizing: border-box; }
html, body, #root { width: 100%; min-height: 100%; margin: 0; }
body { min-height: 100vh; background: var(--bg); color: var(--text); line-height: 1.5; -webkit-tap-highlight-color: transparent; }
button, input, select { font: inherit; color: inherit; }
button { cursor: pointer; }
a { color: var(--main); text-underline-offset: .18em; }
::selection { background: color-mix(in srgb, var(--main) 42%, transparent); color: var(--text); }
:focus-visible { outline: 2px solid var(--main); outline-offset: 3px; }
.app-shell { width: min(100% - 48px, 1120px); min-height: 100vh; margin: 0 auto; display: flex; flex-direction: column; }
.topbar { min-height: 76px; display: flex; align-items: center; gap: 22px; padding: 15px 0; }
.brand { display: inline-flex; align-items: center; gap: 10px; padding: 4px 0; color: var(--text); background: transparent; border: 0; font-size: 24px; letter-spacing: -.04em; white-space: nowrap; }
.logo { width: 40px; height: 24px; }
.topbar nav { flex: 1; display: flex; align-items: center; gap: 4px; }
.nav-button, .footer button, .footer a { min-height: 40px; padding: 7px 10px; border: 0; background: transparent; color: var(--sub); text-decoration: none; }
.nav-button:hover, .footer :is(button, a):hover, .nav-button[aria-current="page"], .zen-toggle[aria-pressed="true"] { color: var(--text); }
.account-link { margin-left: auto; }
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
.button:disabled { opacity: .55; cursor: wait; }
.plain-button { min-height: 40px; padding: 7px 12px; border: 0; background: transparent; color: var(--sub); }
.plain-button:hover { color: var(--text); }
.key-hints { display: flex; justify-content: center; gap: 26px; margin: 14px 0 0; color: var(--sub); font-size: 13px; }
kbd { padding: 1px 5px; border-radius: 3px; background: var(--sub); color: var(--bg); font: inherit; font-size: .86em; }
.last-result { margin: 0 0 38px 90px; color: var(--sub); }
.last-result strong { color: var(--text); font-weight: 400; }
.last-result em { color: var(--main); font-style: normal; }
.footer { display: flex; justify-content: space-between; align-items: center; padding: 14px 0 18px; color: var(--sub); font-size: 13px; }
.footer :is(a, button) { padding-left: 0; padding-right: 0; }
.content-page { flex: 1; width: min(100%, 850px); margin: 15px auto 50px; }
.content-page > h1 { margin: 0 0 28px; font-size: 27px; font-weight: 500; }
.content-page > p { max-width: 680px; color: var(--sub); }
.settings-group { margin: 0 0 32px; }
.settings-group > h2, .history-list > h2 { margin: 0 0 12px; padding-bottom: 8px; border-bottom: 1px solid color-mix(in srgb, var(--text) 16%, transparent); font-size: 17px; font-weight: 500; }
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
.stats-list { display: flex; gap: 40px; margin: 24px 0 38px; }
.stats-list div { min-width: 100px; }
.stats-list dt { color: var(--sub); font-size: 13px; }
.stats-list dd { margin: 3px 0 0; color: var(--main); font-size: 24px; }
.history-list { margin-bottom: 24px; }
.history-row { display: grid; grid-template-columns: minmax(0, 1fr) 90px 90px; gap: 12px; padding: 10px 0; border-bottom: 1px solid color-mix(in srgb, var(--text) 8%, transparent); font-size: 13px; }
.history-row span:nth-child(n+2) { color: var(--sub); text-align: right; }
.danger { color: var(--error); padding-left: 0; }
.notice { position: fixed; z-index: 10; top: 76px; left: 50%; max-width: calc(100vw - 32px); margin: 0; padding: 8px 14px; transform: translateX(-50%); background: var(--text); color: var(--bg); font-size: 14px; }
.suggestions { position: absolute; z-index: 12; top: calc(100% + 8px); left: 0; width: min(100%, 520px); max-height: 280px; overflow: auto; background: var(--alt); border: 1px solid color-mix(in srgb, var(--text) 14%, transparent); }
.suggestions button { display: block; width: 100%; padding: 8px 10px; border: 0; background: transparent; color: var(--text); text-align: left; }
.suggestions button:hover { background: color-mix(in srgb, var(--main) 18%, var(--alt)); }
.run-screen { position: fixed; inset: 0; display: flex; flex-direction: column; background: var(--bg); }
.run-bar { min-height: 56px; display: flex; align-items: center; gap: 22px; padding: 5px 22px; background: var(--bg); }
.run-target { flex: 1; min-width: 0; overflow: hidden; color: var(--sub); text-overflow: ellipsis; white-space: nowrap; }
.run-target strong { color: var(--text); font-weight: 400; }
.run-count { white-space: nowrap; }
.run-clock { color: var(--main); font-size: 23px; font-variant-numeric: tabular-nums; }
.article-scroll { flex: 1; min-height: 0; overflow-y: auto; background: var(--bg); outline: 0; }
.wiki-page { max-width: 960px; margin: 0 auto; padding: 24px 20px 64px; color: var(--text); font-family: sans-serif; font-size: 16px; line-height: 1.6; overflow-wrap: break-word; }
.wiki-page > h1 { margin: 0 0 12px; padding-bottom: 5px; border-bottom: 1px solid color-mix(in srgb, var(--text) 26%, transparent); font-size: 1.9em; line-height: 1.25; font-weight: 500; }
.wiki-body { display: flow-root; }
.wiki-body p { margin: .5em 0 1em; }
.wiki-body .mw-heading { margin: 1.4em 0 .4em; }
.wiki-body h2, .wiki-body h3, .wiki-body h4 { color: var(--text); font-weight: 600; line-height: 1.35; }
.wiki-body h2 { border-bottom: 1px solid color-mix(in srgb, var(--text) 20%, transparent); font-size: 1.5em; }
.wiki-body h3 { font-size: 1.2em; }
.wiki-body a[data-article] { color: var(--main); text-decoration: none; cursor: pointer; }
.wiki-body a[data-article]:hover { text-decoration: underline; }
.wiki-body a[data-target="true"] { border-radius: 2px; padding-inline: .18em; background: var(--main); color: var(--bg); }
.wiki-body a:not([href]) { color: inherit; cursor: default; }
.wiki-body img { max-width: 100%; height: auto; }
.wiki-body table { max-width: 100%; border-collapse: collapse; color: inherit; }
.wiki-body th, .wiki-body td { padding: 4px 7px; border: 1px solid color-mix(in srgb, var(--text) 22%, transparent); }
.wiki-body figure, .wiki-body .infobox, .wiki-body .sidebar, .wiki-body .navbox { max-width: 100%; background: var(--alt); }
.wiki-body .mw-editsection, .wiki-body .navbar, .wiki-body .noprint:not(.gallery), .wiki-body .metadata:not(.sistersitebox), .wiki-body .shortdescription { display: none !important; }
.article-credit { margin-top: 34px; color: var(--sub); font-size: 13px; }
.loading-state { padding: 30vh 24px; color: var(--sub); text-align: center; }
.bare-shell { width: 100%; }
.zen-area { min-height: 100vh; width: min(100% - 40px, 720px); margin: 0 auto; align-items: center; justify-content: center; gap: 14px; padding: 56px 0; text-align: center; }
.zen-area .pair-picker { width: 100%; align-items: center; gap: 42px; }
.zen-area .pair-end { display: flex; width: 100%; flex-direction: column; align-items: center; gap: 2px; }
.zen-area .side-label { font-size: 15px; }
.zen-area .title-wrap { width: 100%; }
.zen-area .title-wrap input { text-align: center; }
.zen-area .pair-actions { margin: 0; justify-content: center; }
.zen-area .key-hints { margin: 16px 0 0; }
.zen-label { position: fixed; top: 12px; left: 50%; padding: 5px 12px; transform: translateX(-50%); border: 0; background: transparent; color: var(--main); }
@media (max-width: 620px) {
  .app-shell { width: calc(100% - 32px); }
  .topbar { min-height: 64px; gap: 8px; }
  .brand { gap: 6px; font-size: 19px; }
  .logo { width: 32px; }
  .topbar nav { gap: 0; }
  .nav-button { padding: 6px 7px; font-size: 13px; }
  .account-link { max-width: 70px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pair-end { grid-template-columns: 44px minmax(0, 1fr); gap: 8px; }
  .side-label { font-size: 15px; }
  .pair-actions { margin-left: 52px; }
  .key-hints { flex-wrap: wrap; gap: 10px 17px; }
  .last-result { margin-left: 52px; font-size: 13px; }
  .setting-row { grid-template-columns: 1fr; gap: 10px; }
  .account-panel { align-items: flex-start; flex-direction: column; }
  .run-bar { gap: 10px; padding-inline: 12px; }
  .run-count { font-size: 13px; }
  .run-clock { font-size: 19px; }
  .wiki-page { padding-inline: 15px; }
  .history-row { grid-template-columns: minmax(0, 1fr) 56px 56px; gap: 5px; font-size: 11px; }
}
html[data-scheme="light"] { color-scheme: light; }
`;