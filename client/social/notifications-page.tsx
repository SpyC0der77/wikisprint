import { usePaginatedQuery } from "convex/react";
import { api, useMutation } from "../api";
import { Link, routeFromPath } from "../routing";
import { useState } from "preact/hooks";
import { SignInWithGoogle } from "../auth";
import { PageHead, Section } from "../ui";
import { FriendActions, PlayerLink, useFriendAction } from "./friend-actions";
import { Invitations } from "./invites";
import type { Social } from "./presence";

export function NotificationsPage({ signedIn, data }: { signedIn: boolean; data: Social }) {
  const actions = useFriendAction();
  const history = usePaginatedQuery(api.notifications.list, {}, { initialNumItems: 25 });
  const markRead = useMutation(api.notifications.markRead);
  const [error, setError] = useState("");
  const requests = data.people.filter((person) => person.state === "incoming");
  const hasInvites = data.people.some((person) => person.invite);
  return (
    <main class="content-page social-page notifications-page">
      <PageHead crumbs={[["play", { page: "play" }], ["notifications", { page: "notifications" }]]}
        title="notifications"
        meta="Your updates, friend requests, and race invitations."
        actions={!signedIn ? <SignInWithGoogle class="button primary" /> : undefined} />
      {!signedIn && <div class="guest-warning" role="note">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 10v4" /><path d="M12 17h.01" /></svg>
        <p><strong>You’re not signed in.</strong> You’re playing as a guest, so your notifications are saved only in this browser and may be lost if you clear site data or use another device. <SignInWithGoogle>Sign in with Google</SignInWithGoogle> to keep them.</p>
      </div>}
      {signedIn && data.profile === undefined && <p role="status">Loading notifications…</p>}
      {signedIn && data.profile !== undefined && <>
        {actions.error && <p class="social-error" role="alert">{actions.error}</p>}
        <Invitations people={data.people} />
        {requests.length > 0 && <Section title="friend requests" aside={<span>{requests.length}</span>}>
          <ul class="social-list">
            {requests.map((person) => <li key={person.key}>
              <span><PlayerLink player={person} /> <span class="social-note">sent you a friend request</span></span>
              <FriendActions playerKey={person.key} state={person.state} actions={actions} />
            </li>)}
          </ul>
        </Section>}
        {!requests.length && !hasInvites && <p class="social-note">You're all caught up. No pending requests or invitations.</p>}
      </>}
      <Section title="history">
        {error && <p class="social-error" role="alert">{error}</p>}
        {history.status === "LoadingFirstPage" ? <p role="status">Loading history…</p> : history.results.length === 0 ? <p class="social-note">No notifications yet.</p> : <ul class="notification-history">
          {history.results.map((item) => <li key={item._id} class={item.read ? "" : "unread"}>
            <div><span class="notification-history-dot" aria-hidden="true" /><Link to={routeFromPath(item.path)}>{item.message}</Link><time dateTime={new Date(item._creationTime).toISOString()}>{new Date(item._creationTime).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time></div>
            {!item.read && <button class="plain-button" type="button" onClick={() => void markRead({ id: item._id }).catch(() => setError("Couldn’t mark notification as read."))}>Mark read</button>}
          </li>)}
        </ul>}
        {history.status === "CanLoadMore" && <button class="plain-button" onClick={() => history.loadMore(25)}>Load more</button>}
        {history.status === "LoadingMore" && <p role="status">Loading more…</p>}
      </Section>
    </main>
  );
}
