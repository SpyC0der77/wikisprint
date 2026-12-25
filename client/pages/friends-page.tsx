import type { Social } from "../social/presence";
import { Invitations } from "../social/invites";
import { SignInWithGoogle } from "../auth";
import { ProfileEditor } from "../social/profile-editor";
import { PlayerSearch } from "../social/player-search";
import { PageHead, Section } from "../ui";
import { PlayerLink, FriendActions, useFriendAction } from "../social/friend-actions";

type Props = { name: string; data: Social; invite: (key: string) => void; busy: boolean };

function FriendsHome({ name, data, invite, busy }: Props) {
  const actions = useFriendAction();
  if (data.profile === undefined) return <p class="social-note" role="status">Loading friends…</p>;
  if (!data.profile)
    return (
      <div class="friends-setup">
        <Section title="create your profile">
          <div class="panel"><ProfileEditor defaultName={name} /></div>
        </Section>
        <PlayerSearch />
      </div>
    );
  const friends = data.people.filter((person) => person.state === "friends").sort((a, b) => Number(b.online) - Number(a.online));
  const outgoing = data.people.filter((person) => person.state === "outgoing");
  return (
    <>
      <Invitations people={data.people} actions={actions} />
      {actions.error && (
        <p class="social-error" role="alert">
          {actions.error}
        </p>
      )}
      <Section title="your friends" aside={<span>{friends.length}</span>}>
        <div class="panel">
          {friends.length ? (
            <ul class="social-list">
              {friends.map((person) => (
                <li key={person.key}>
                  <span>
                    <PlayerLink player={person} />{" "}
                    <small class={person.online ? "online" : "social-note"}>
                      ● {person.online === null ? "status unavailable" : person.online ? "online" : "offline"}
                    </small>
                  </span>
                  <div class="social-actions">
                    <button class="button primary" disabled={busy} onClick={() => invite(person.key)}>
                      invite to race
                    </button>
                    <FriendActions playerKey={person.key} state={person.state} actions={actions} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p class="social-note">Add someone from their profile to get started.</p>
          )}
        </div>
      </Section>
      <Section title="sent requests" aside={<span>{outgoing.length}</span>}>
        <div class="panel">
          {outgoing.length ? (
            <ul class="social-list">
              {outgoing.map((person) => (
                <li key={person.key}>
                  <span><PlayerLink player={person} /></span>
                  <FriendActions playerKey={person.key} state={person.state} actions={actions} />
                </li>
              ))}
            </ul>
          ) : (
            <p class="social-note">No sent requests.</p>
          )}
        </div>
      </Section>
      <PlayerSearch />
      <Section title="your profile" aside={<PlayerLink player={data.profile} />}>
        <div class="panel">
          <ProfileEditor profile={data.profile} defaultName={name} />
        </div>
      </Section>
    </>
  );
}

export function FriendsPage({ signedIn, ...props }: Props & { signedIn: boolean }) {
  return (
    <main class="content-page social-page friends-page">
      <PageHead
        crumbs={[
          ["play", { page: "play" }],
          ["friends", { page: "friends" }],
        ]}
        title="friends"
        meta={signedIn ? undefined : "Sign in to publish a profile and add friends."}
        actions={signedIn ? undefined : <SignInWithGoogle class="button primary" />}
      />
      {signedIn ? <FriendsHome {...props} /> : <PlayerSearch />}
    </main>
  );
}
