import { useState } from "preact/hooks";
import { api, useMutation } from "../api";
import { Link } from "../routing";
import { Section, PairText } from "../ui";
import type { Social } from "./presence";

export function Invitations({ people, framed = false }: Pick<Social, "people"> & { framed?: boolean }) {
  const dismiss = useMutation(api.social.dismissInvite);
  const [error, setError] = useState("");
  const count = people.filter((person) => person.invite).length;
  if (!count) return null;
  const content = <>
    <ul class="social-list">
      {people.map(
        ({ key, name, invite }) =>
          invite && (
            <li key={key}>
              <span>
                {name} · <PairText from={invite.from} to={invite.to} />
              </span>
              <div class="social-actions">
                <Link class="button primary" to={{ page: "race", code: invite.code }}>
                  Open lobby
                </Link>
                <button
                  class="button"
                  onClick={() =>
                    void dismiss({ key, code: invite.code }).catch(() => setError("Couldn’t dismiss invite."))
                  }
                >
                  Dismiss
                </button>
              </div>
            </li>
          ),
      )}
    </ul>
    {error && <p role="alert">{error}</p>}
  </>;
  return (
    <Section title="race invites" aside={framed ? <span>{count}</span> : undefined}>
      {framed ? <div class="panel">{content}</div> : content}
    </Section>
  );
}
