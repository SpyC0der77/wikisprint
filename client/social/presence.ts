import { useEffect, useRef, useState } from "preact/hooks";
import { api, useQuery } from "../api";

import { useHeartbeat } from "./heartbeat";

export function useSocial(running: boolean) {
  const data = useQuery(api.social.socialHome, {});
  const key = data?.profile?.key;
  const members = (data?.people ?? []).filter((person) => person !== null);
  useHeartbeat(key);
  const [now, setNow] = useState(Date.now);
  const [messages, setMessages] = useState<string[]>([]);
  const previous = useRef(new Map<string, { online: boolean | null; code?: string }>());
  useEffect(() => {
    previous.current.clear();
    setMessages([]);
  }, [key]);
  useEffect(() => {
    if (!key) return;
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [key]);
  const people = members.map((person) => ({
    ...person,
    online: person.online,
    invite: person.invite && person.invite.expires > now ? person.invite : null,
  }));
  useEffect(() => {
    if (!data) return;
    const next = new Map<string, { online: boolean | null; code?: string }>();
    const changes: string[] = [];
    for (const person of people) {
      if (person.state !== "friends") continue;
      const last = previous.current.get(person.key);
      const code = person.invite?.code;
      if (last && last.online !== null && person.online !== null && last.online !== person.online)
        changes.push(`${person.name} went ${person.online ? "online" : "offline"}`);
      if (last && code && code !== last.code) changes.push(`${person.name} invited you to race`);
      next.set(person.key, { online: person.online, code });
    }
    previous.current = next;
    if (changes.length) setMessages((queue) => [...queue, ...changes]);
  }, [data, now]);
  const toast = running ? undefined : messages[0];
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setMessages((queue) => queue.slice(1)), 3500);
    return () => window.clearTimeout(timer);
  }, [toast, messages]);
  return {
    profile: data?.profile,
    people,
    toast,
    online: people.filter((p) => p.online).length,
    pending: people.reduce((count, p) => count + Number(p.state === "incoming") + Number(!!p.invite), 0),
  };
}

export type Social = ReturnType<typeof useSocial>;
