import type { ComponentChildren, HTMLAttributes } from "preact";
import { RACE_CODE_RE, isDateKey } from "../shared/daily";
import { PROFILE_ID_RE } from "../shared/social";

export type Page = "play" | "settings" | "about" | "profile" | "friends" | "notifications" | "player" | "pair" | "run" | "result" | "leaderboards" | "race" | "missing";
export type Route = { page: Page; from?: string; to?: string; id?: string; date?: string; code?: string };
const encodeTitle = (title: string) => encodeURIComponent(title.replace(/ /g, "_"));
const decodePart = (part: string) => { try { return decodeURIComponent(part); } catch { return ""; } };
export function routeFromPath(pathname: string): Route {
  const [head = "", ...rest] = pathname.replace(/\/+$/, "").split("/").slice(1);
  if (!head || head === "index.html" || head === "auth") return { page: "play" };
  if (rest.length === 0 && (head === "settings" || head === "about")) return { page: head };
  if (rest.length === 0 && (head === "account" || head === "profile")) return { page: "profile" };
  if ((head === "friends" || head === "notifications") && rest.length === 0) return { page: head };
  if (head === "player" && rest.length === 1 && PROFILE_ID_RE.test(rest[0])) return { page: "player", id: rest[0] };
  if ((head === "leaderboards" || head === "leaderboard") && (rest.length === 0 || (rest.length === 1 && isDateKey(rest[0])))) return { page: "leaderboards", date: rest[0] };
  if (head === "pair" && rest.length === 2) {
    const [from, to] = rest.map((part) => decodePart(part).replace(/_/g, " ").trim());
    if (from && to) return { page: "pair", from, to };
  }
  if (head === "race" && rest.length === 1 && RACE_CODE_RE.test(rest[0])) return { page: "race", code: rest[0] };
  if (head === "run" && rest.length === 1 && decodePart(rest[0])) return { page: "run", id: decodePart(rest[0]) };
  if (head === "result" && rest.length === 1 && decodePart(rest[0])) return { page: "result", id: decodePart(rest[0]) };
  return { page: "missing" };
}
export function pathFor(route: Route) {
  switch (route.page) {
    case "play": return "/";
    case "profile": return "/account";
    case "player": return `/player/${route.id ?? ""}`;
    case "leaderboards": return route.date ? `/leaderboards/${route.date}` : "/leaderboards";
    case "pair": return `/pair/${encodeTitle(route.from ?? "")}/${encodeTitle(route.to ?? "")}`;
    case "run": return `/run/${encodeURIComponent(route.id ?? "")}`;
    case "result": return `/result/${encodeURIComponent(route.id ?? "")}`;
    case "race": return `/race/${route.code ?? ""}`;
    case "missing": return location.pathname;
    default: return `/${route.page}`;
  }
}
export const pairUrl = (from: string, to: string) => new URL(pathFor({ page: "pair", from, to }), location.origin).href;
export let navigate: (route: Route) => void = () => {};
export function setNavigate(fn: (route: Route) => void) { navigate = fn; }
export function Link({ to, children, ...rest }: { to: Route; children?: ComponentChildren; class?: string; role?: "menuitem"; title?: string; "aria-label"?: string; "aria-current"?: HTMLAttributes<HTMLAnchorElement>["aria-current"]; onPointerEnter?: HTMLAttributes<HTMLAnchorElement>["onPointerEnter"]; onFocus?: HTMLAttributes<HTMLAnchorElement>["onFocus"] }) {
  return <a {...rest} href={pathFor(to)} onClick={(event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }}>{children}</a>;
}
