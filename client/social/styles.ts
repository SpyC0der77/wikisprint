export const socialStyles = `
.social-page { overflow-wrap: anywhere; }
.social-page summary { cursor: pointer; color: var(--main); }
.social-form { display: grid; gap: 12px; margin: 12px 0; }
.social-form label { display: grid; gap: 6px; }
.social-form input, .social-form textarea { width: 100%; padding: 12px; border: 1px solid var(--sub); border-radius: 6px; background: var(--alt); color: var(--text); font: inherit; }
.social-form button { justify-self: start; }
.app-shell > .friends-page .section-head h2 { font-size: 21px; letter-spacing: -.015em; color: var(--text); }
.friends-setup { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 32px; }
.friends-setup > .section { margin: 0; }
.friends-setup > .section + .section { padding-left: 32px; border-left: 1px solid color-mix(in srgb, var(--sub) 35%, transparent); }
.friends-page form.social-form { gap: 18px; margin-bottom: 0; }
.friends-page .profile-help { margin: 0; font-size: 15px; line-height: 1.5; color: color-mix(in srgb, var(--text) 65%, var(--sub)); }
.friends-page .social-form label > span, .friends-page .social-form label { font-size: 15px; }
.friends-page .social-form :is(input,textarea) { font-size: 16px; padding: 10px 12px; }
.player-search { position: relative; }
.player-search svg { position: absolute; width: 18px; top: 50%; left: 13px; transform: translateY(-50%); color: var(--sub); pointer-events: none; }
.social-page .player-search input[type=search] { padding-left: 40px; }
.player-search input::placeholder { color: color-mix(in srgb, var(--sub) 70%, var(--text)); }
@media (max-width: 760px) {
  .friends-setup { grid-template-columns: minmax(0, 1fr); gap: 26px; }
  .friends-setup > .section + .section { padding: 22px 0 0; border-left: 0; border-top: 1px solid color-mix(in srgb, var(--sub) 35%, transparent); }
}
.profile-socials .profile-help { padding: 10px 0 14px; }
.social-icon { display: inline-block; width: 1.1em; height: 1.1em; flex: none; }
.handle-label { display: inline-flex; align-items: center; gap: 7px; }

.handle-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); gap: 14px; }
.profile-links { display: flex; align-items: center; margin-bottom: 24px; isolation: isolate; }
.profile-links a {
  display: inline-flex; align-items: center; position: relative; min-width: 0;
  padding: 0 10px; height: 42px; border-radius: 99px; border: 2px solid var(--bg);
  background: color-mix(in srgb, var(--alt) 86%, var(--text)); color: var(--text);
  text-decoration: none; transition: background .18s, color .18s;
}
.profile-links a + a { margin-left: -13px; }
.profile-links .social-icon { width: 18px; height: 18px; }
.social-handle {
  max-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  font-size: 14px; font-weight: 500; opacity: 0;
  transition: max-width .22s ease, padding .22s ease, opacity .15s;
}
.profile-links a:is(:hover,:focus-visible) { z-index: 1; color: white; background: var(--brand); text-decoration: none; }
.profile-links a[data-platform="Spotify"]:is(:hover,:focus-visible) { color: #101010; }
.profile-links a[data-platform="TikTok"]:is(:hover,:focus-visible) .social-icon { filter: drop-shadow(-1px -1px #25f4ee) drop-shadow(1px 1px #fe2c55); }
.profile-links a[data-platform="Instagram"]:is(:hover,:focus-visible) { background-image: linear-gradient(120deg,#f77737,#c13584 45%,#833ab4); }
.profile-links a:is(:hover,:focus-visible) .social-handle { max-width: 22em; padding-left: 8px; opacity: 1; }
@media (max-width: 620px) {
  .profile-links { flex-wrap: wrap; row-gap: 4px; }
  .profile-links a { padding: 0 10px; }
  .profile-links a:is(:hover,:focus-visible) .social-handle { max-width: max(70px, calc(100vw - 288px)); }
}
@media (prefers-reduced-motion: reduce) {
  .profile-links a, .social-handle { transition: none; }
}
.social-list { list-style: none; padding: 0; margin: 0; }
.social-list li, .social-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.social-list li { justify-content: space-between; padding: 12px 0; border-bottom: 1px solid color-mix(in srgb, var(--sub) 25%, transparent); }
.social-list a:not(.button), .lb-name a { color: var(--main); text-underline-offset: 3px; }
.social-note, .social-list small { color: var(--sub); font-size: .85em; }
.social-error { color: var(--error); }
.online, .social-list .online { color: color-mix(in srgb, #36b578 70%, var(--text)); white-space: nowrap; }
a.toast { pointer-events: auto; text-decoration: none; }
`;
