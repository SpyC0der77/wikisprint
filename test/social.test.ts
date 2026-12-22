import { normalizeHandles } from "../shared/socialLinks.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { friendPair, relationship, friendActionAllowed } from "../shared/social.ts";

test("both directions use the same friendship and only the recipient can accept", () => {
  assert.equal(friendPair("alice", "bob"), friendPair("bob", "alice"));
  const request = { sender: "alice", accepted: 0 };
  assert.equal(relationship("alice", request), "outgoing");
  assert.equal(relationship("bob", request), "incoming");
  assert.equal(friendActionAllowed("outgoing", "accept"), false);
  assert.equal(friendActionAllowed("incoming", "accept"), true);
  assert.equal(friendActionAllowed("incoming", "cancel"), false);
  assert.equal(friendActionAllowed("outgoing", "cancel"), true);
  assert.equal(friendActionAllowed("incoming", "decline"), true);
  assert.equal(friendActionAllowed("incoming", "request"), false);
});

test("accepted friends can remove each other and stale requests do nothing", () => {
  const edge = { sender: "alice", accepted: 1 };
  for (const viewer of ["alice", "bob"]) {
    assert.equal(relationship(viewer, edge), "friends");
    assert.equal(friendActionAllowed("friends", "remove"), true);
    for (const action of ["accept", "decline", "cancel", "request"]) {
      assert.equal(friendActionAllowed("friends", action), false);
    }
  }
  assert.equal(friendActionAllowed(relationship("alice", null), "request"), true);
  assert.equal(friendActionAllowed("none", "accept"), false);
});

test("profile links accept handles, omit cleared fields and reject URL paths", () => {
  assert.deepEqual(normalizeHandles({ GitHub: " @octo-cat ", X: "", unknown: "other" }), { GitHub: "octo-cat" });
  for (const handle of ["..", "https://example.com", "a/b", "a?b", "a".repeat(41)])
    assert.throws(() => normalizeHandles({ Instagram: handle }));
});

test("Discord and Spotify links store only profile IDs", () => {
  const ids = { Discord: "123456789012345678", Spotify: "listener42" };
  assert.deepEqual(normalizeHandles({
    Discord: "https://discord.com/users/" + ids.Discord,
    Spotify: "https://open.spotify.com/user/listener42?si=example",
  }), ids);
  assert.deepEqual(normalizeHandles(ids), ids);
  assert.throws(() => normalizeHandles({ Discord: "@name" }));
  assert.throws(() => normalizeHandles({ Spotify: "https://open.spotify.com/artist/example" }));
});
