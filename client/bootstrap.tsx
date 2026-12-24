import { useEffect, useState } from "preact/hooks";
import { ConvexAuthProvider, useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth } from "convex/react";
import { api, convex, useQuery } from "./api";
import { App } from "./index";

function Session() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { signIn } = useAuthActions();
  const [failed, setFailed] = useState(false);
  const [transfer, setTransfer] = useState(() => sessionStorage.getItem("wikisprint.transfer"));
  const player = useQuery(api.identity.current, isAuthenticated ? {} : "skip");
  useEffect(() => {
    if (!isLoading && !isAuthenticated && !failed) {
      void signIn("anonymous").catch(() => setFailed(true));
    }
  }, [isLoading, isAuthenticated, failed, signIn]);
  useEffect(() => {
    if (!player?.isSignedIn || !transfer || failed) return;
    void convex
      .mutation(api.history.finishUpgrade, { token: transfer })
      .then(() => {
        sessionStorage.removeItem("wikisprint.transfer");
        setTransfer(null);
      })
      .catch(() => setFailed(true));
  }, [player?.isSignedIn, transfer, failed]);
  if (failed)
    return (
      <main class="loading-state">
        <button class="button" onClick={() => setFailed(false)}>
          Retry sign-in
        </button>
      </main>
    );
  if (!player || (player.isSignedIn && transfer)) return <main class="loading-state">wikisprint</main>;
  return <App key={player.userId} auth={player} />;
}

export default function Bootstrap() {
  return (
    <ConvexAuthProvider client={convex}>
      <Session />
    </ConvexAuthProvider>
  );
}
