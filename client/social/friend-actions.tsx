import { useState } from "preact/hooks";
import { api, useMutation } from "../api";
import { Link } from "../routing";
import type { FriendAction, PlayerCard, Relationship } from "../../shared/social";

export function PlayerLink({ player }: { player: PlayerCard }) {
  return <Link to={{ page: "player", id: player.key }}>{player.name}</Link>;
}

export function useFriendAction() {
  const change = useMutation(api.social.changeFriendship);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function act(key: string, action: FriendAction) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await change({ key, action });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t update the friendship.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, act };
}

export function FriendActions({
  playerKey,
  state,
  actions,
}: {
  playerKey: string;
  state: Relationship;
  actions: ReturnType<typeof useFriendAction>;
}) {
  const button = (action: FriendAction, label: string, primary = false) => (
    <button
      type="button"
      class={primary ? "button primary" : "button"}
      disabled={actions.busy}
      onClick={() => void actions.act(playerKey, action)}
    >
      {label}
    </button>
  );
  return (
    <div class="social-actions">
      {state === "none" && button("request", "Add friend", true)}
      {state === "incoming" && (
        <>
          {button("accept", "Accept", true)}
          {button("decline", "Decline")}
        </>
      )}
      {state === "outgoing" && button("cancel", "Cancel request")}
      {state === "friends" && button("remove", "Remove friend")}
    </div>
  );
}
