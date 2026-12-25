import { icons, SocialIcon } from "../social/social-icon";
import { platforms } from "../../shared/socialLinks";
import { useState } from "preact/hooks";
import { SignInWithGoogle } from "../auth";
import { api, useQuery } from "../api";
import { formatTime, plural, rulesLabel, type Rules } from "../model";
import { Link, pathFor, type Route } from "../routing";
import { PageHead, NotFoundPage, Section, PairText } from "../ui";
import { PlayerLink, FriendActions, useFriendAction } from "../social/friend-actions";

function ScoreLink({ board }: { board: string }) {
  const match = /^(?:(nofind|links)\/)?(pair|daily):(.+)$/.exec(board);
  if (!match) return <span>{board}</span>;
  const [, mode, kind, value] = match;
  const rules = rulesLabel((mode ?? "classic") as Rules);
  if (kind === "daily")
    return (
      <span>
        <Link to={{ page: "leaderboards", date: value }}>daily {value}</Link> <small>{rules}</small>
      </span>
    );
  const [from, to] = value.split("|");
  if (!from || !to) return <span>{value}</span>;
  return (
    <span>
      <Link to={{ page: "pair", from, to }}>
        <PairText from={from} to={to} />
      </Link>{" "}
      <small>{rules}</small>
    </span>
  );
}

export function PlayerPage({
  playerKey,
  signedIn,
  decimals,
}: {
  playerKey: string;
  signedIn: boolean;
  decimals: number;
}) {
  const profile = useQuery(api.social.publicProfile, { key: playerKey });
  const actions = useFriendAction();
  const [copyMessage, setCopyMessage] = useState("");
  const crumbs: [string, Route][] = [["play", { page: "play" }], ["friends", { page: "friends" }], ["profile", { page: "friends" }]];
  if (profile === undefined)
    return (
      <main class="content-page social-page">
        <PageHead crumbs={crumbs} title="profile" meta="Loading profile…" />
      </main>
    );
  if (!profile)
    return (
      <NotFoundPage crumbs={crumbs} title="profile not found" meta="This profile doesn't exist."
        actions={<><Link class="button primary" to={{ page: "play" }}>back to play</Link><Link class="plain-button" to={{ page: "friends" }}>find players</Link></>} />
    );
  const friendButton = profile.own ? (
    <Link class="button" to={{ page: "friends" }}>
      edit profile
    </Link>
  ) : profile.canRequest ? (
    <FriendActions playerKey={profile.key} state={profile.state} actions={actions} />
  ) : signedIn ? (
    <Link class="button primary" to={{ page: "friends" }}>
      create a profile to add friends
    </Link>
  ) : (
    <SignInWithGoogle class="button primary" />
  );
  async function copyProfile() {
    const url = new URL(pathFor({ page: "player", id: playerKey }), location.origin);
    try {
      await navigator.clipboard.writeText(url.href);
      setCopyMessage("Profile link copied.");
    } catch {
      setCopyMessage("Couldn't copy the link. You can copy it from the address bar.");
    }
  }
  const stateText =
    profile.state === "incoming"
      ? "Sent you a friend request."
      : profile.state === "outgoing"
        ? "Friend request sent."
        : profile.state === "friends"
          ? "You're friends."
          : "";
  return (
    <main class="content-page social-page">
      <PageHead
        crumbs={crumbs}
        title={profile.name}
        meta={profile.bio}
        actions={
          <>
            {friendButton}
            <button class="plain-button" type="button" onClick={() => void copyProfile()}>
              copy profile link
            </button>
          </>
        }
      />
      {profile.handles && Object.keys(profile.handles).length > 0 && (
        <nav class="profile-links" aria-label="Social links">
          {platforms.map(([platform, base]) => {
            const handle = profile.handles?.[platform];
            const label = platform === "Discord" || platform === "Spotify" ? handle : "@" + handle;
            return handle && (
              <a key={platform} data-platform={platform}
                style={{ "--brand": "#" + icons[platform].hex }}
                aria-label={platform + ": " + label} href={base + encodeURIComponent(handle)} target="_blank" rel="noopener noreferrer nofollow ugc">
                <SocialIcon platform={platform} />
                <span class="social-handle">{label}</span>
              </a>
            );
          })}
        </nav>
      )}
      {stateText && (
        <p class="social-note" role="status">
          {stateText}
        </p>
      )}
      {copyMessage && (
        <p class="social-note" role="status">
          {copyMessage}
        </p>
      )}
      {actions.error && (
        <p class="social-error" role="alert">
          {actions.error}
        </p>
      )}
      {profile.canRequest && !profile.own && (
        <Section title={plural(profile.mutualCount, "mutual friend")}>
          <div class="panel">
            {profile.mutuals.length ? (
              <ul class="social-list">
                {profile.mutuals.map((person) => (
                  <li key={person.key}>
                    <PlayerLink player={person} />
                  </li>
                ))}
              </ul>
            ) : (
              <p class="social-note">You don't share any friends yet.</p>
            )}
            {profile.mutualCount > profile.mutuals.length && (
              <p class="social-note">And {profile.mutualCount - profile.mutuals.length} more.</p>
            )}
          </div>
        </Section>
      )}
      <Section title="public scores">
        <div class="panel">
          {profile.scores.length ? (
            <ul class="social-list">
              {profile.scores.map((score) => (
                <li key={score.board}>
                  <ScoreLink board={score.board} />
                  <span class="social-note">
                    {formatTime(score.timeMs, decimals)}s · {plural(score.clicks, "click")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p class="social-note">No leaderboard scores yet.</p>
          )}
        </div>
      </Section>
    </main>
  );
}
