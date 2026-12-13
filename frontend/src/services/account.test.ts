import assert from "node:assert/strict";
import { test } from "node:test";
import { clearStore, initialOf, nameProblem, roleLabel, without } from "./account.ts";

test("avatar initial", () => {
  assert.equal(initialOf("  ira"), "I");
  assert.equal(initialOf(""), "X");
  assert.equal(initialOf("😀 Sam"), "😀");
});

test("name rule matches onboarding: 2 to 24 after trimming", () => {
  assert.notEqual(nameProblem(" a "), "");
  assert.equal(nameProblem(" Ab "), "");
  assert.equal(nameProblem("x".repeat(24)), "");
  assert.notEqual(nameProblem("x".repeat(25)), "");
});

test("removing one id keeps the rest", () => {
  assert.deepEqual(without(["c1", "c2", "c3"], "c2"), ["c1", "c3"]);
  assert.deepEqual(without(["c1"], "zz"), ["c1"]);
});

test("role labels", () => {
  assert.equal(roleLabel("therapist"), "Professional");
  assert.equal(roleLabel("companion"), "Companion");
});

test("clearStore removes every xoto key, and only those", () => {
  const data = new Map([["xoto.a", "1"], ["other", "2"], ["xoto.b", "3"], ["xoto.c", "4"]]);
  const store = {
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
  };
  clearStore(store);
  assert.deepEqual([...data.keys()], ["other"]);
});
