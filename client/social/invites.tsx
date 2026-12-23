import { useState } from "preact/hooks";
import { api, useMutation } from "../api";
import { Link } from "../routing";
import { Section } from "../ui";
import type { Social } from "./presence";

export function Invitations({ people }: Pick<Social, "people">) {
  const dismiss = useMutation(api.social.dismissInvite);
  const [error, setError] = useState("");
  if (!people.some((person) => person.invite)) return null;
  return (
    <Section title="race invites">
      <ul class="social-list">
        {people.map(
          ({ key, name, invite }) =>
            invite && (
              <li key={key}>
                <span>
                  {name} · {invite.from} → {invite.to}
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
                    dismiss
                  </button>
                </div>
              </li>
            ),
        )}
      </ul>
      {error && <p role="alert">{error}</p>}
    </Section>
  );
}
