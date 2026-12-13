import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accept, applyCall, type Booking, bookingLabel, canJoin, canStart, cancelBooking, clashing, expire, fund, history, incoming, isBusy,
  missed, profileProblem, reject, seed, toCall, totals, upcoming, whyShut,
} from "./pro.ts";
import { transition } from "./sessions.ts";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const ask = () => incoming(NOW);
const get = (list: Booking[], status: Booking["status"]) => list.filter((b) => b.status === status);

test("a request can be accepted or declined only while it is open", () => {
  const b = ask();
  assert.equal(accept(b, NOW + 59_000).status, "accepted");
  assert.equal(reject(b).status, "rejected");
  // The contract expires an instant request after 60 seconds.
  assert.throws(() => accept(b, NOW + 60_000));
  assert.throws(() => accept(accept(b, NOW), NOW));
  assert.throws(() => reject({ ...b, status: "completed" }));
});

test("unanswered requests expire, nothing else does", () => {
  const b = ask();
  assert.equal(expire([b], NOW + 59_999)[0].status, "requested");
  assert.equal(expire([b], NOW + 60_000)[0].status, "expired");
  assert.equal(expire([accept(b, NOW)], NOW + 120_000)[0].status, "accepted");
});

test("no call before the client's money is secured", () => {
  const accepted = accept(ask(), NOW);
  assert.equal(canStart(accepted), false);
  assert.equal(bookingLabel(accepted), "Waiting for payment");
  const paid = fund(accepted);
  assert.equal(canStart(paid), true);
  assert.equal(bookingLabel(paid), "Paid");
  assert.equal(toCall(accepted).state, "accepted");
  assert.equal(toCall(paid).state, "paid");
  assert.throws(() => fund(ask()));
});

test("the call screen's session writes back onto the booking", () => {
  const paid = fund(accept(ask(), NOW));
  const live = applyCall(paid, transition(toCall(paid), "live", NOW));
  assert.equal(live.status, "active");
  assert.equal(live.charged_amount_paise, 0);
  const done = applyCall(live, transition(toCall(live), "ended", NOW + 20 * 60_000));
  assert.equal(done.status, "completed");
  assert.equal(done.duration_seconds, 20 * 60);
  // A prepaid block is charged whole, in paise.
  assert.equal(done.charged_amount_paise, paid.pricing_snapshot.amount);
});

test("only a booking that has not started can be cancelled", () => {
  const paid = fund(accept(ask(), NOW));
  const gone = cancelBooking(paid, NOW);
  assert.equal(gone.status, "cancelled");
  assert.equal(bookingLabel(gone), "You cancelled");
  assert.throws(() => cancelBooking({ ...paid, status: "active" }, NOW));
});

test("one session at a time: a live call or an accepted instant request blocks another", () => {
  assert.equal(isBusy([ask()]), false);
  assert.equal(isBusy([accept(ask(), NOW)]), true);
  assert.equal(isBusy([{ ...ask(), status: "active" }]), true);
  // A booking for later does not.
  assert.equal(isBusy([{ ...ask(), status: "accepted", scheduled_at: new Date(NOW + 3_600_000).toISOString() }]), false);
});

test("the seeded list splits into upcoming (soonest first) and history (newest first)", () => {
  const list = seed(NOW);
  const next = upcoming(list, NOW);
  const past = history(list, NOW);
  assert.equal(next.length + past.length, list.length);
  assert.ok(next.length > 0 && past.length > 0);
  assert.deepEqual(next.map((b) => b.service_session_id), [...next].sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!)).map((b) => b.service_session_id));
  const when = (b: Booking) => b.ended_at ?? b.scheduled_at ?? b.requested_at;
  assert.deepEqual(past.map(when), past.map(when).sort().reverse());
  assert.equal(new Set(list.map((b) => b.service_session_id)).size, list.length);
  assert.ok(next.some((b) => canJoin(b, NOW)), "the demo needs one session that can be joined");
});

test("the waiting room opens 15 minutes ahead, and only once paid", () => {
  const paid = fund(accept(ask(), NOW));
  const later = (ms: number) => ({ ...paid, scheduled_at: new Date(NOW + ms).toISOString() });
  assert.equal(canJoin(paid, NOW), true); // instant
  assert.equal(canJoin(later(15 * 60_000), NOW), true);
  assert.equal(canJoin(later(16 * 60_000), NOW), false);
  assert.equal(canJoin(later(-60_000), NOW), true);
  assert.equal(canJoin({ ...later(0), secured_amount_paise: 0 }, NOW), false);
  assert.equal(canJoin({ ...later(3_600_000), status: "active" }, NOW), true);
});

test("a booking nobody started drops out of upcoming once its block has passed", () => {
  const booked = { ...fund(accept(ask(), NOW)), scheduled_at: new Date(NOW).toISOString() };
  const after = NOW + booked.pricing_snapshot.block_minutes * 60_000;
  assert.equal(missed(booked, after - 1), false);
  assert.equal(missed(booked, after), true);
  assert.equal(upcoming([booked], after).length, 0);
  assert.equal(history([booked], after).length, 1);
  assert.equal(bookingLabel(booked, after), "Didn’t start");
  assert.equal(canJoin(booked, after), false);
  assert.ok(whyShut(booked, after));
});

test("the shut waiting room says why", () => {
  const accepted = accept(ask(), NOW);
  assert.equal(whyShut(accepted, NOW), "Waiting for the client to pay");
  assert.equal(whyShut(fund(accepted), NOW), null);
  assert.ok(whyShut({ ...fund(accepted), scheduled_at: new Date(NOW + 3_600_000).toISOString() }, NOW));
});

test("a request clashes with a booking that starts before it would end", () => {
  const request = ask(); // 50 minutes
  const at = (minutes: number): Booking => ({ ...fund(accept(ask(), NOW)), service_session_id: "b", scheduled_at: new Date(NOW + minutes * 60_000).toISOString() });
  assert.equal(clashing(request, [at(10)], NOW)?.service_session_id, "b");
  assert.equal(clashing(request, [at(-20)], NOW)?.service_session_id, "b"); // already due
  assert.equal(clashing(request, [at(50)], NOW), undefined);
  assert.equal(clashing(request, [at(-60)], NOW), undefined); // missed
});

test("totals count completed sessions only", () => {
  const list = seed(NOW);
  const done = get(list, "completed");
  assert.deepEqual(totals(history(list, NOW)), {
    sessions: done.length,
    seconds: done.reduce((n, b) => n + b.duration_seconds, 0),
    paidPaise: done.reduce((n, b) => n + b.charged_amount_paise, 0),
  });
});

test("profile edits stay inside the limits of PATCH /professionals/me", () => {
  assert.equal(profileProblem({ title: "Psychologist", specialization: ["Sleep"], bio: "" }), "");
  assert.ok(profileProblem({ title: " ", specialization: ["Sleep"], bio: "" }));
  assert.ok(profileProblem({ title: "x".repeat(121), specialization: ["Sleep"], bio: "" }));
  assert.ok(profileProblem({ title: "Psychologist", specialization: [], bio: "" }));
  assert.ok(profileProblem({ title: "Psychologist", specialization: Array(21).fill("a"), bio: "" }));
  assert.ok(profileProblem({ title: "Psychologist", specialization: ["Sleep"], bio: "x".repeat(3001) }));
});
