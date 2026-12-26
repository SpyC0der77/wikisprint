import { useState } from "preact/hooks";
import { api, useMutation } from "../api";
import { Link } from "../routing";
import { Section, PairText } from "../ui";
import type { Social } from "./presence";
import { FriendActions, PlayerLink, useFriendAction } from "./friend-actions";

export function Invitations({ people, actions }: Pick<Social, "people"> & { actions: ReturnType<typeof useFriendAction> }) {
  const dismiss = useMutation(api.social.dismissInvite);
  const [error, setError] = useState("");
  const requests = people.filter((person) => person.state === "incoming");
  const invites = people.filter((person) => person.invite);
  const count = requests.length + invites.length;
  if (!count) return null;
  return (
    <Section title="requests & invites" aside={<span>{count}</span>}>
      <div class="panel">
        <ul class="social-list">
          {requests.map((person) => (
            <li key={person.key}>
              <span>
                <PlayerLink player={person} /> <span class="social-note">sent you a friend request</span>
              </span>
              <FriendActions playerKey={person.key} state={person.state} actions={actions} />
            </li>
          ))}
          {invites.map(({ key, name, invite }) => invite && (
            <li key={`invite-${key}`}>
              <span>
                {name} · <PairText from={invite.from} to={invite.to} />
              </span>
              <div class="social-actions">
                <Link class="button primary" to={{ page: "race", code: invite.code }}>
                  open lobby
                </Link>
                <button
                  class="button"
                  onClick={() =>
                    void dismiss({ key, code: invite.code }).catch(() => setError("Couldn't dismiss invite."))
                  }
                >
                  dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
        {error && <p class="social-error" role="alert">{error}</p>}
      </div>
    </Section>
  );
}
