import type { Social } from "./presence";
import { Invitations } from "./invites";
import { SignInWithGoogle } from "../auth";
import { ProfileEditor } from "./profile-editor";
import { PlayerSearch } from "./player-search";
import { PageHead, Section } from "../ui";
import { PlayerLink, FriendActions, useFriendAction } from "./friend-actions";

type Props = { name: string; data: Social; invite: (key: string) => void; busy: boolean };

function FriendsHome({ name, data, invite, busy }: Props) {
  const actions = useFriendAction();
  if (data.profile === undefined) return <p role="status">Loading friends?</p>;
  if (!data.profile)
    return (
      <div class="friends-setup">
        <Section title="create your profile">
          <ProfileEditor defaultName={name} />
        </Section>
        <PlayerSearch />
      </div>
    );
  const groups = [
    ["friends", "your friends", "Add someone from their profile to get started."],
    ["incoming", "friend requests", "No open requests."],
    ["outgoing", "sent requests", "No sent requests."],
  ] as const;
  return (
    <>
      <Invitations people={data.people} />
      <PlayerSearch />
      <Section title="your profile" aside={<PlayerLink player={data.profile} />}>
        <details>
          <summary>edit profile</summary>
          <ProfileEditor profile={data.profile} defaultName={name} />
        </details>
      </Section>
      {actions.error && (
        <p class="social-error" role="alert">
          {actions.error}
        </p>
      )}
      {groups.map(([state, title, empty]) => {
        const people = data.people
          .filter((person) => person.state === state)
          .sort((a, b) => Number(b.online) - Number(a.online));
        return (
          <Section key={state} title={title} aside={<span>{people.length}</span>}>
            {people.length ? (
              <ul class="social-list">
                {people.map((person) => (
                  <li key={person.key}>
                    <span>
                      <PlayerLink player={person} />{" "}
                      {state === "friends" && (
                        <small class={person.online ? "online" : "social-note"}>
                          ● {person.online === null ? "status unavailable" : person.online ? "online" : "offline"}
                        </small>
                      )}
                    </span>
                    <div class="social-actions">
                      {state === "friends" && (
                        <button class="button primary" disabled={busy} onClick={() => invite(person.key)}>
                          invite to race
                        </button>
                      )}
                      <FriendActions playerKey={person.key} state={state} actions={actions} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p class="social-note">{empty}</p>
            )}
          </Section>
        );
      })}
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
