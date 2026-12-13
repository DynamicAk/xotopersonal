import assert from "node:assert/strict";
import { test } from "node:test";
import { armStart, balance, block, blockedIds, canStart, charge, confirmAdult, isAdult, markMet, deckFor, deckQueue, dropChat, getCompanion, lastPassed, leftLabel, MIN_START_MINUTES, meter, meterRuns, resumeBalance, saveChat, savedChat, savedDeck, saveDeck, settle, spendStart, startArmed, startProblem, topicStarter, topUp, workedCost } from "./companions.ts";

test("the first minute is free, then each started minute is charged", () => {
  assert.equal(meter(59, 8, 100).spent, 0);
  assert.equal(meter(61, 8, 100).spent, 8);
  assert.equal(meter(120, 8, 100).spent, 8);
  assert.equal(meter(121, 8, 100).spent, 16);
});

test("warns at two minutes left, pauses at zero and never overdraws", () => {
  assert.equal(meter(60, 10, 30).low, false);
  assert.equal(meter(120, 10, 30).low, true);
  const end = meter(9999, 10, 35);
  assert.deepEqual([end.spent, end.balance, end.paused], [30, 5, true]);
});

test("worked cost agrees with the meter", () => {
  assert.equal(workedCost(10, 8), 72);
  assert.equal(workedCost(1, 8), 0);
});

test("starting needs five paid minutes in the wallet", () => {
  assert.equal(canStart(8 * MIN_START_MINUTES, 8), true);
  assert.equal(canStart(8 * MIN_START_MINUTES - 1, 8), false);
});

test("the deck keeps a stable order, online first, and filters by mood", () => {
  const all = deckFor("all");
  assert.ok(all.length >= 8);
  const firstOffline = all.findIndex((c) => !c.online);
  assert.ok(firstOffline === -1 || all.slice(firstOffline).every((c) => !c.online));
  assert.deepEqual(deckFor("all").map((c) => c.id), all.map((c) => c.id));
  assert.ok(deckFor("unwind").every((c) => c.mood === "unwind"));
});

test("the meter holds still while blocking, reporting or offline", () => {
  const live = { live: true, paused: false, online: true, held: false };
  assert.equal(meterRuns(live), true);
  for (const off of [{ held: true }, { paused: true }, { online: false }, { live: false }]) assert.equal(meterRuns({ ...live, ...off }), false);
});

// A browser-shaped store, so the wallet and block list can be tested in node.
const store = new Map<string, string>();
const shelf = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
Object.assign(globalThis, { window: { localStorage: shelf, sessionStorage: shelf } });
const ira = getCompanion("c1")!;
const dev = getCompanion("c8")!;

test("a chat cannot start when blocked, away or short of five paid minutes", () => {
  assert.equal(startProblem(ira, 40, []), null);
  assert.equal(startProblem(ira, 39, []), "short");
  assert.equal(startProblem(dev, 999, []), "away");
  assert.equal(startProblem(ira, 999, ["c1"]), "blocked");
});

test("each started minute is taken once, as it starts", () => {
  store.clear();
  topUp(100);
  let paid = 0;
  for (const s of [30, 61, 62, 120, 121]) paid = settle(meter(s, 8, 100).spent, paid);
  assert.deepEqual([paid, balance()], [16, 84]);
  assert.equal(settle(16, paid), 16);
  assert.equal(balance(), 84);
});

test("topping up a paused chat resumes it without charging the same minutes again", () => {
  assert.equal(meter(240, 10, 35).paused, true);
  const more = meter(240, 10, 135);
  assert.deepEqual([more.paused, more.spent], [false, 30]);
});

test("a blocked companion leaves the deck and stays blocked", () => {
  store.clear();
  block("c1");
  block("c1");
  assert.deepEqual(blockedIds(), ["c1"]);
  assert.ok(!deckFor("all", blockedIds()).some((c) => c.id === "c1"));
});

test("a chat request needs its own Start, and the Start is used up", () => {
  store.clear();
  assert.equal(startArmed("c1"), false);
  armStart("c1");
  assert.deepEqual([startArmed("c1"), startArmed("c2")], [true, false]);
  spendStart("c1");
  assert.equal(startArmed("c1"), false);
});

test("time left is shown in whole minutes, never as a seconds countdown", () => {
  assert.deepEqual([779, 120, 119, 60, 59, 0].map(leftLabel), ["About 12 min", "About 2 min", "About 1 min", "About 1 min", "Under 1 min", "None"]);
});

test("a chat kept in the tab comes back without a second free minute or a second charge", () => {
  store.clear();
  topUp(100);
  const paid = settle(meter(121, 8, 100).spent, 0);
  saveChat({ id: "c1", seconds: 121, paid, msgs: [] });
  const back = savedChat()!;
  const bill = meter(back.seconds, 8, resumeBalance(back.paid));
  assert.deepEqual([bill.spent, bill.free, settle(bill.spent, back.paid), balance()], [16, false, 16, 84]);
  // Money spent elsewhere in the meantime cannot be spent again here.
  charge(80);
  assert.equal(meter(999, 8, resumeBalance(back.paid)).spent, 16);
  dropChat();
  assert.equal(savedChat(), null);
});

test("passes survive a change of mood, and the last one can be brought back", () => {
  store.clear();
  assert.deepEqual(savedDeck(), {});
  saveDeck({ mood: "unwind", passed: ["c1"] });
  assert.deepEqual(savedDeck(), { mood: "unwind", passed: ["c1"] });
  assert.ok(!deckQueue("all", ["c1"]).some((c) => c.id === "c1"));
  assert.equal(deckQueue("all", [], "c3")[0].id, "c3");
  assert.equal(deckQueue("all", ["c3"], "c3")[0].id, "c1");
  assert.equal(lastPassed("unwind", ["c1", "c2"], []), "c1");
  assert.equal(lastPassed("unwind", ["c1"], ["c1"]), undefined);
});

test("someone you have chatted with goes to the back of the deck, not out of it", () => {
  store.clear();
  saveDeck({ mood: "all", passed: ["c2"], front: "c1" });
  markMet("c1");
  assert.deepEqual(savedDeck(), { mood: "all", passed: ["c2"], met: ["c1"] });
  const q = deckQueue("all", ["c2"], undefined, ["c1"]).map((c) => c.id);
  assert.deepEqual([q[0], q.at(-1)], ["c3", "c1"]);
  markMet("c1");
  assert.deepEqual(savedDeck().met, ["c1"]);
});

test("the age confirmation is remembered", () => {
  store.clear();
  assert.equal(isAdult(), false);
  confirmAdult();
  assert.equal(isAdult(), true);
});

test("a topic starter only comes from the companion's own list", () => {
  assert.equal(topicStarter(ira, "0"), "Hi! Could we start with Music?");
  for (const bad of [null, "", "9", "-1", "1.5", "Music"]) assert.equal(topicStarter(ira, bad), "");
});
