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
  const unread = history.results.filter((item) => !item.read).length;
  const historySection = (
    <Section title="history" aside={unread > 0 ? <span>{unread} unread</span> : undefined}>
      <div class="panel">
        {error && <p class="social-error" role="alert">{error}</p>}
        {history.status === "LoadingFirstPage" ? (
          <p class="notification-loading" role="status">Loading history…</p>
        ) : history.results.length === 0 ? (
          <div class="notification-empty">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg>
            <div>
              <p class="notification-empty-title">No notifications yet</p>
              <p class="notification-empty-copy">Friend requests, race invites, and race updates will show up here.</p>
            </div>
          </div>
        ) : (
          <ul class="notification-history">
            {history.results.map((item) => (
              <li key={item._id} class={item.read ? "" : "unread"}>
                <div>
                  <span class="notification-history-dot" aria-hidden="true" />
                  <Link to={routeFromPath(item.path)}>{item.message}</Link>
                  <time dateTime={new Date(item._creationTime).toISOString()}>{new Date(item._creationTime).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
                </div>
                {!item.read && <button class="plain-button" type="button" onClick={() => void markRead({ id: item._id }).catch(() => setError("Couldn’t mark notification as read."))}>Mark read</button>}
              </li>
            ))}
          </ul>
        )}
        {history.status === "CanLoadMore" && <button class="plain-button notification-more" onClick={() => history.loadMore(25)}>Load more</button>}
        {history.status === "LoadingMore" && <p class="notification-loading" role="status">Loading more…</p>}
      </div>
    </Section>
  );
  return (
    <main class="content-page dash social-page notifications-page">
      <PageHead crumbs={[["play", { page: "play" }], ["notifications", { page: "notifications" }]]}
        title="notifications"
        meta="Your updates, friend requests, and race invitations."
        actions={!signedIn ? <SignInWithGoogle class="button primary" /> : undefined} />
      {!signedIn && <div class="guest-warning" role="note">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 10v4" /><path d="M12 17h.01" /></svg>
        <p><strong>You’re not signed in.</strong> You’re playing as a guest, so your notifications are saved only in this browser and may be lost if you clear site data or use another device. <SignInWithGoogle>Sign in with Google</SignInWithGoogle> to keep them.</p>
      </div>}
      {signedIn && data.profile === undefined && <p role="status">Loading notifications…</p>}
      {signedIn && data.profile !== undefined ? (
        <>
          {actions.error && <p class="social-error" role="alert">{actions.error}</p>}
          <div class="dash-grid notifications-grid">
            <div class="dash-col">{historySection}</div>
            <div class="dash-col">
              <Invitations people={data.people} framed />
              <Section title="friend requests" aside={<span>{requests.length}</span>}>
                <div class="panel">
                  {requests.length > 0 ? (
                    <ul class="social-list">
                      {requests.map((person) => <li key={person.key}>
                        <span><PlayerLink player={person} /> <span class="social-note">sent you a friend request</span></span>
                        <FriendActions playerKey={person.key} state={person.state} actions={actions} />
                      </li>)}
                    </ul>
                  ) : hasInvites ? (
                    <p class="leaderboard-empty">No pending friend requests.</p>
                  ) : (
                    <div class="notification-empty notification-empty-compact">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.4 2.4 4.6-5" /></svg>
                      <div>
                        <p class="notification-empty-title">You're all caught up</p>
                        <p class="notification-empty-copy">No pending friend requests or race invitations.</p>
                      </div>
                    </div>
                  )}
                </div>
              </Section>
            </div>
          </div>
        </>
      ) : historySection}
    </main>
  );
}
