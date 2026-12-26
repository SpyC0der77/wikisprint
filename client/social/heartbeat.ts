import { useEffect } from "preact/hooks";
import { api, useMutation } from "../api";

export function useHeartbeat(profileKey?: string) {
  const heartbeat = useMutation(api.social.heartbeat);
  useEffect(() => {
    if (!profileKey) return;
    const session = crypto.randomUUID();
    const publish = () => {
      if (navigator.onLine) void heartbeat({ session, online: !document.hidden }).catch(() => {});
    };
    publish();
    const timer = window.setInterval(() => {
      if (!document.hidden) publish();
    }, 25_000);
    document.addEventListener("visibilitychange", publish);
    window.addEventListener("online", publish);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", publish);
      window.removeEventListener("online", publish);
      void heartbeat({ session, online: false }).catch(() => {});
    };
  }, [heartbeat, profileKey]);
}
