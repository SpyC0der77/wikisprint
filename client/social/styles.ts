export const socialStyles = `
.social-page { overflow-wrap: anywhere; }
.social-page summary { cursor: pointer; color: var(--main); }
.social-form { display: grid; gap: 12px; margin: 12px 0; }
.social-form label { display: grid; gap: 6px; }
.social-form input, .social-form textarea { width: 100%; padding: 12px; border: 1px solid var(--sub); border-radius: 6px; background: var(--alt); color: var(--text); font: inherit; }
.social-form button { justify-self: start; }
.panel > .social-form:first-child { margin-top: 0; }
.panel > .social-form:last-child { margin-bottom: 0; }
.friends-setup { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 32px; }
.friends-setup > .section { margin: 0; }
.friends-setup > .section + .section { padding-left: 32px; border-left: 1px solid color-mix(in srgb, var(--sub) 35%, transparent); }
.friends-page form.social-form { gap: 18px; margin-bottom: 0; }
.friends-page .profile-help { margin: 0; font-size: 15px; line-height: 1.5; color: color-mix(in srgb, var(--text) 65%, var(--sub)); }
.friends-page .social-form label > span, .friends-page .social-form label { font-size: 15px; }
.friends-page .social-form :is(input,textarea) { font-size: 16px; padding: 10px 12px; }
.player-search { position: relative; }
.player-search svg { position: absolute; width: 18px; top: 50%; left: 13px; transform: translateY(-50%); color: var(--sub); pointer-events: none; }
.social-page .player-search input[type=search] { padding-left: 40px; border: 0; }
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
.guest-warning { display: flex; align-items: flex-start; gap: 10px; margin: 0 0 22px; padding: 12px 14px; border: 1px solid color-mix(in srgb, var(--main) 35%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--main) 8%, transparent); font-size: 14px; line-height: 1.5; }
.guest-warning svg { flex: none; margin-top: 2px; color: var(--main); }
.guest-warning p { margin: 0; }
.guest-warning strong { color: var(--main); font-weight: 600; }
.guest-warning button, .guest-warning a { padding: 0; border: 0; background: none; color: var(--main); font: inherit; text-decoration: underline; text-underline-offset: .18em; }
.notification-history { list-style: none; margin: 0; padding: 0; }
.notification-history li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 16px 0; border-bottom: 1px solid color-mix(in srgb, var(--sub) 25%, transparent); }
.notification-history li:first-child { padding-top: 0; }
.notification-history li:last-child { padding-bottom: 0; border-bottom: 0; }
.notification-history li > div { display: grid; grid-template-columns: 8px minmax(0, 1fr); gap: 5px 12px; align-items: baseline; }
.notification-history a { color: var(--text); text-decoration: none; }
.notification-history a:hover { color: var(--main); }
.notification-history time { grid-column: 2; color: var(--sub); font-size: 13px; }
.notification-history-dot { width: 7px; height: 7px; border-radius: 50%; background: transparent; }
.notification-history .unread .notification-history-dot { background: var(--main); }
.notification-history .unread a { font-weight: 600; }
.notification-history button { white-space: nowrap; }
.notification-loading { margin: 0; color: var(--sub); font-size: 13px; }
.notification-more { margin-top: 12px; padding: 4px 0 0; font-size: 13px; }
.notification-empty { display: flex; align-items: flex-start; gap: 12px; }
.notification-empty > svg { flex: none; margin-top: 1px; color: var(--main); }
.notification-empty-title { margin: 0; color: var(--text); font-size: 14px; font-weight: 500; }
.notification-empty-copy { margin: 4px 0 0; color: var(--sub); font-size: 13px; line-height: 1.5; }
.notifications-grid .section { margin-bottom: 28px; }
.notifications-page .panel .social-list li { padding: 12px 0; }
.notifications-page .panel .social-list li:first-child { padding-top: 0; }
.notifications-page .panel .social-list li:last-child { padding-bottom: 0; border-bottom: 0; }
.social-list { list-style: none; padding: 0; margin: 0; }
.social-list li, .social-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.social-list li { justify-content: space-between; padding: 12px 0; border-bottom: 1px solid color-mix(in srgb, var(--sub) 25%, transparent); }
.social-list a:not(.button), .lb-name a { color: var(--main); text-underline-offset: 3px; }
.social-note, .social-list small { color: var(--sub); font-size: .85em; }
.social-error { color: var(--error); }
.friends-nav { gap: 7px; }
.friends-nav .online { display: inline-flex; align-items: center; gap: 3px; font-size: .85em; }
.online, .social-list .online { color: color-mix(in srgb, #36b578 70%, var(--text)); white-space: nowrap; }
a.toast { pointer-events: auto; text-decoration: none; }
`;
