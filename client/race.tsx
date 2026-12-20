import { useEffect, useState } from "preact/hooks";
import { RACE_MAX_PLAYERS } from "../shared/daily";

export type Racer = { name: string; clicks: number; current: string; status: string; finishMs: number | null; host: boolean; me: boolean };
export type RaceView = { code: string; from: string; to: string; rules: string; startsAt: number | null; isHost: boolean; joined: boolean; racers: Racer[] };

const MODE_LABEL: Record<string, string> = { classic: "casual", nofind: "normal", links: "link list" };
const STATUS_ORDER: Record<string, number> = { finished: 0, racing: 1, unverified: 2, quit: 3 };

export function raceStandings(racers: Racer[]): Racer[] {
  return [...racers].sort((a, b) => {
    const order = (STATUS_ORDER[a.status] ?? 4) - (STATUS_ORDER[b.status] ?? 4);
    if (order) return order;
    if (a.status === "finished") return (a.finishMs ?? Infinity) - (b.finishMs ?? Infinity);
    if (a.status === "racing") return b.clicks - a.clicks;
    return 0;
  });
}

/** The server clock, ticking while active. */
export function useServerNow(offset: number, active: boolean) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    setNow(Date.now() + offset);
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now() + offset), 100);
    return () => window.clearInterval(timer);
  }, [offset, active]);
  return now;
}

const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`;

function statusCell(racer: Racer, decimals: number) {
  if (racer.status === "finished" && racer.finishMs !== null) return <strong>{(racer.finishMs / 1000).toFixed(decimals)}s</strong>;
  if (racer.status === "racing") return racer.current ? <>on <em>{racer.current}</em></> : "starting";
  if (racer.status === "unverified") return <span class="chip chip-warn" title="The time or route didn't check out">unverified</span>;
  return racer.status;
}

export function RacePage({ race, offset, decimals, busy, error, onJoin, onLeave, onStart, onCopyLink, onPlayAgain }: {
  race: RaceView | null | undefined; offset: number; decimals: number; busy: boolean; error: string;
  onJoin: () => void; onLeave: () => void; onStart: () => void; onCopyLink: () => void; onPlayAgain?: () => void;
}) {
  const counting = !!race?.startsAt;
  const now = useServerNow(offset, counting && Date.now() + offset < (race?.startsAt ?? 0) + 1000);
  if (race === undefined) return <main class="content-page dash race-page" />;
  if (race === null) return <main class="content-page dash race-page">
    <h1>race not found</h1>
    <p class="leaderboard-empty">This race link doesn't exist anymore. Races are cleared after a day.</p>
  </main>;
  const started = race.startsAt !== null && now >= race.startsAt;
  const counting_down = race.startsAt !== null && now < race.startsAt;
  const done = started && race.racers.every((racer) => racer.status !== "racing");
  const watching = started && !race.joined;
  return <main class="content-page dash race-page">
    <header class="page-head">
      <h1>{race.from} <span class="title-arrow" aria-hidden="true">→</span><span class="sr-only"> to </span> <em>{race.to}</em></h1>
      <p class="page-meta">race · {MODE_LABEL[race.rules] ?? race.rules} · code {race.code} · {race.racers.length}/{RACE_MAX_PLAYERS} players{watching && <span class="chip">spectating · read-only</span>}</p>
    </header>
    {error && <p class="race-error" role="alert">{error}</p>}
    {race.startsAt === null && <section class="section">
      <div class="section-head"><h2>lobby</h2></div>
      <div class="panel">
        <ul class="race-lobby">{race.racers.map((racer) => <li class={racer.me ? "race-me" : ""}>
          <span>{racer.name}{racer.me ? " (you)" : ""}</span>{racer.host && <span class="chip">host</span>}
        </li>)}</ul>
        <div class="race-actions">
          {!race.joined && <button class="button primary" disabled={busy} onClick={onJoin}>join race</button>}
          {race.joined && race.isHost && <button class="button primary" disabled={busy} onClick={onStart}>start race</button>}
          {race.joined && !race.isHost && <span class="race-wait">waiting for the host to start…</span>}
          <button class="plain-button" onClick={onCopyLink}>copy invite link</button>
          {race.joined && <button class="plain-button" disabled={busy} onClick={onLeave}>{race.isHost ? "cancel race" : "leave"}</button>}
        </div>
      </div>
    </section>}
    {counting_down && <div class="race-countdown" role="timer" aria-live="polite">
      <span class="race-count">{Math.max(1, Math.ceil((race.startsAt! - now) / 1000))}</span>
      <span class="race-ready">{race.joined ? "get ready" : "starting"}</span>
    </div>}
    {started && <section class="section">
      <div class="section-head"><h2>standings</h2>{!race.joined && <span class="section-aside" role="status">This race already started. You're watching live — spectating is read-only.</span>}</div>
      <div class="panel">
        <ol class="race-standings">{raceStandings(race.racers).map((racer, i) => <li class={racer.me ? "race-me" : ""}>
          <span class="race-rank">{racer.status === "finished" ? i + 1 : "–"}</span>
          <span class="race-name">{racer.name}{racer.me ? " (you)" : ""}</span>
          <span class="race-status">{statusCell(racer, decimals)}</span>
          <span class="race-clicks">{plural(racer.clicks, "click")}</span>
        </li>)}</ol>
        <div class="race-actions">
          {done && race.joined && onPlayAgain && <button class="button primary" disabled={busy} onClick={onPlayAgain}>new race, same pair</button>}
          <button class="plain-button" onClick={onCopyLink}>copy race link</button>
        </div>
      </div>
    </section>}
  </main>;
}

/** Opponents' progress, shown under the run bar while racing. */
export function RaceHud({ race }: { race: RaceView }) {
  const others = raceStandings(race.racers).filter((racer) => !racer.me);
  if (!others.length) return null;
  return <div class="race-hud" aria-label="Other racers">{others.map((racer) => <span class={`race-hud-item race-hud-${racer.status}`}>
    <strong>{racer.name}</strong>
    {racer.status === "finished" && racer.finishMs !== null ? ` · ✓ ${(racer.finishMs / 1000).toFixed(1)}s`
      // Progress is sent only while the deploy has writes to spare, so a racer may show nothing until they finish.
      : racer.status === "racing" ? (racer.clicks || racer.current ? ` · ${plural(racer.clicks, "click")}${racer.current ? ` · ${racer.current}` : ""}` : " · racing")
      : ` · ${racer.status}`}
  </span>)}</div>;
}

export const raceStyles = `
.race-page .page-head h1 em { color: var(--main); font-style: normal; }
.race-error { color: var(--error); font-size: 14px; }
.race-lobby, .race-standings { margin: 0; padding: 0; list-style: none; }
.race-lobby li { display: flex; align-items: center; gap: 10px; padding: 6px 0; }
.race-standings li { display: grid; grid-template-columns: 2ch minmax(0, 1fr) minmax(0, 1.4fr) auto; align-items: center; gap: 12px; margin: 0 -10px; padding: 8px 10px; border-radius: 6px; }
.race-me { color: var(--main); }
.race-standings li.race-me { background: color-mix(in srgb, var(--main) 10%, transparent); }
.race-rank, .race-clicks, .race-wait { color: var(--sub); font-size: 13px; }
.race-name, .race-status { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.race-status em { font-style: normal; color: var(--text); }
.race-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin-top: 14px; }
.race-countdown { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 40px 0; }
.race-count { color: var(--main); font-size: 96px; line-height: 1; font-variant-numeric: tabular-nums; }
.race-ready { color: var(--sub); }
.race-hud { display: flex; gap: 18px; overflow-x: auto; padding: 4px 22px; background: var(--alt); color: var(--sub); font-size: 13px; white-space: nowrap; scrollbar-width: none; flex-shrink: 0; }
.race-hud strong { color: var(--text); font-weight: 500; }
.race-hud-finished strong { color: var(--main); }
.race-hud-quit, .race-hud-unverified { opacity: .6; }
@media (max-width: 620px) {
  .race-standings li { grid-template-columns: 2ch minmax(0, 1fr) auto; }
  .race-status { grid-column: 2 / -1; grid-row: 2; font-size: 13px; }
  .race-count { font-size: 72px; }
  .race-hud { padding-inline: 12px; }
}
`;
