import { useAuthActions } from "@convex-dev/auth/react";
import { useState } from "preact/hooks";
import { api, useMutation, useQuery } from "./api";

export function SignInWithGoogle({ class: className }: { class: string }) {
  const { signIn } = useAuthActions();
  const player = useQuery(api.identity.current);
  const beginUpgrade = useMutation(api.history.beginUpgrade);
  const [failed, setFailed] = useState(false);
  return (
    <button
      class={className}
      disabled={!player}
      onClick={async () => {
        try {
          if (player && !player.isSignedIn) {
            const token = await beginUpgrade({});
            sessionStorage.setItem("wikisprint.transfer", token);
            sessionStorage.setItem("wikisprint.upgrade", player.userId);
          }
          await signIn("google", { redirectTo: location.pathname + location.search });
        } catch {
          setFailed(true);
        }
      }}
    >
      {failed ? "retry Google sign-in" : "sign in with Google"}
    </button>
  );
}
