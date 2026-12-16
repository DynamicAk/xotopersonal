import assert from "node:assert/strict";
import test from "node:test";
import { blockedFor, demoDoor, homeFor } from "./door.ts";

test("each kind of account has one home, and a deliberate link still wins", () => {
  assert.equal(homeFor("therapist", null), "/therapy/pro");
  assert.equal(homeFor("companion", null), "/companion");
  assert.equal(homeFor("admin", null), "/admin");
  assert.equal(homeFor("admin", "/therapy/pro"), "/admin");
  assert.equal(homeFor("admin", "/admin?uid=x"), "/admin?uid=x");
  assert.equal(homeFor("member", null), "/therapy/home");
  assert.equal(homeFor("member", "/therapy/p/3"), "/therapy/p/3");
  for (const restricted of ["/admin/applications?status=pending", "/therapy/pro", "/companion/chats", "/account/../admin"]) {
    assert.equal(homeFor("member", restricted), "/therapy/home", restricted);
  }
  // A link may not send anyone to another person's page or off the site.
  assert.equal(homeFor("member", "//evil.example"), "/therapy/home");
  // A companion or applicant is not sent to member pages by a stale link.
  assert.equal(homeFor("companion", "/therapy/home"), "/companion");
  assert.equal(homeFor("companion", "/companion/chats"), "/companion/chats");
});

test("the demo reads the door from the saved session", () => {
  assert.equal(demoDoor("pro", false), "therapist");
  assert.equal(demoDoor("companion", false), "companion"); // a companion account on the chat server
  assert.equal(demoDoor("client", true), "companion"); // someone who applied
  assert.equal(demoDoor("client", false), "member");
  assert.equal(demoDoor(undefined, false), "member");
});

test("a professional's deliberate link stays inside their own pages", () => {
  assert.equal(homeFor("therapist", "/therapy/pro/sessions?view=history"), "/therapy/pro/sessions?view=history");
  assert.equal(homeFor("therapist", "/therapy/home"), "/therapy/pro");
  assert.equal(homeFor("therapist", "/therapy/profile"), "/therapy/pro");
  assert.equal(homeFor("therapist", "//evil.example"), "/therapy/pro");
});

test("companions and professionals are kept off member pages, members off nothing here", () => {
  const member = ["/people", "/friends", "/therapy/home", "/therapy/sessions", "/therapy/match", "/therapy/request/p1", "/therapy/session/s1", "/therapy/p/p1"];
  for (const path of member) {
    assert.equal(blockedFor(path, "member"), false, path);
    assert.equal(blockedFor(path, "companion"), true, path);
    assert.equal(blockedFor(path, "therapist"), true, path);
  }
  // The chat is where a companion answers; a professional has no use for it.
  assert.equal(blockedFor("/friends/chat/c1", "companion"), false);
  assert.equal(blockedFor("/friends/chat/c1", "therapist"), true);
  for (const path of ["/", "/account", "/support", "/companion", "/therapy/me", "/therapy/pro", "/therapy/pro/sessions", "/therapy/pro/session/demo-101", "/therapy/pro/profile"]) {
    assert.equal(blockedFor(path, "therapist"), false, path);
  }
});

test("an admin starts at the dashboard and is kept off member pages", () => {
  assert.equal(homeFor("admin", "//evil.example"), "/admin");
  assert.equal(homeFor("admin", "/support"), "/support");
  for (const path of ["/people", "/friends", "/therapy/home", "/therapy/p/p1"]) assert.equal(blockedFor(path, "admin"), true, path);
  assert.equal(blockedFor("/admin", "admin"), false);
});
