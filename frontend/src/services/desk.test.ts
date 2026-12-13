import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCEPT_SECONDS } from "./companions.ts";
import { acceptChat, billed, declineChat, deskModeFor, endChat, expireChats, incomingChat, isBusy, isLiveChat, lengthOf, past, seedChats, today } from "./desk.ts";

const NOW = new Date(2026, 11, 7, 15, 0).getTime();

test("a chat request can be answered only while it is open", () => {
  const c = incomingChat(NOW);
  assert.equal(acceptChat(c, NOW + (ACCEPT_SECONDS - 1) * 1000).status, "active");
  assert.equal(declineChat(c).status, "declined");
  assert.throws(() => acceptChat(c, NOW + ACCEPT_SECONDS * 1000));
  assert.throws(() => declineChat(acceptChat(c, NOW)));
  assert.equal(expireChats([c], NOW + ACCEPT_SECONDS * 1000)[0].status, "expired");
  assert.equal(expireChats([c], NOW + 1000)[0].status, "requested");
});

test("ending a chat records how long it ran, once", () => {
  const live = acceptChat(incomingChat(NOW), NOW);
  const done = endChat(live, NOW + 150_000);
  assert.deepEqual([done.status, done.seconds, done.ended_at], ["completed", 150, new Date(NOW + 150_000).toISOString()]);
  assert.throws(() => endChat(done, NOW + 200_000));
  assert.equal(isLiveChat(live), true);
  assert.equal(isBusy([live]), true);
  assert.equal(isBusy([incomingChat(NOW)]), true);
  assert.equal(isBusy([done]), false);
});

test("a short chat is never shown as 0 min", () => {
  assert.deepEqual([lengthOf(0), lengthOf(59), lengthOf(60), lengthOf(150)], ["Under 1 min", "Under 1 min", "1 min", "2 min"]);
});

test("what a member is billed follows the member side's meter: first minute free, then per started minute", () => {
  const live = acceptChat(incomingChat(NOW), NOW);
  assert.equal(billed(endChat(live, NOW + 59_000)), 0);
  assert.equal(billed(endChat(live, NOW + 61_000)), 8);
  assert.equal(billed(endChat(live, NOW + 180_000)), 16);
});

test("today counts only today's finished chats; history keeps 30 days, newest first", () => {
  const list = seedChats(NOW);
  const t = today(list, NOW);
  const mine = list.filter((c) => c.status === "completed" && new Date(c.ended_at!).toDateString() === new Date(NOW).toDateString());
  assert.ok(mine.length > 0);
  assert.equal(t.chats, mine.length);
  assert.equal(t.billed, mine.reduce((n, c) => n + billed(c), 0));
  const old = { ...mine[0], id: "old", requested_at: new Date(NOW - 31 * 86_400_000).toISOString() };
  const shown = past([old, ...list], NOW);
  assert.equal(shown.some((c) => c.id === "old"), false);
  assert.deepEqual(shown.map((c) => c.requested_at), shown.map((c) => c.requested_at).sort().reverse());
});

test("the demo desk is only for a browser-approved applicant", () => {
  assert.equal(deskModeFor("client", { demoApproved: true }), "demo");
  assert.equal(deskModeFor("client", { demoApproved: false }), "none");
  assert.equal(deskModeFor("companion", null), "account");
  assert.equal(deskModeFor("client", null), "none");
  assert.equal(deskModeFor("pro", { demoApproved: true }), "none");
});
