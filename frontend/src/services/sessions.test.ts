import assert from "node:assert/strict";
import { test } from "node:test";
import { callTimer, clock, transition, type Session } from "./sessions.ts";

const base: Session = { id: "s", proId: "p1", proName: "A", mode: "voice", priceInr: 900, blockMinutes: 50, state: "requested", createdAt: 0 };

test("the paid path runs in order and stamps start and end", () => {
  let s = base;
  for (const to of ["accepted", "payment_pending", "paid", "live", "ended"] as const) s = transition(s, to, 5000);
  assert.equal(s.state, "ended");
  assert.equal(s.startedAt, 5000);
  assert.equal(s.endedAt, 5000);
});

test("no call without payment, nothing after the end", () => {
  assert.throws(() => transition(base, "live"));
  assert.throws(() => transition({ ...base, state: "accepted" }, "paid"));
  assert.throws(() => transition({ ...base, state: "ended" }, "live"));
});

test("timer warns at five minutes and stops at the block limit", () => {
  assert.deepEqual(callTimer(0, 50, 0), { used: 0, left: 3000, warn: false, over: false });
  assert.equal(callTimer(0, 50, 2_699_000).warn, false);
  assert.equal(callTimer(0, 50, 2_700_000).warn, true);
  assert.deepEqual(callTimer(0, 50, 9_999_000), { used: 3000, left: 0, warn: false, over: true });
  assert.equal(clock(65), "1:05");
});
