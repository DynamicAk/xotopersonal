import assert from "node:assert/strict";
import test from "node:test";
import { turn } from "./eyes.ts";

test("the eyes turn toward the pointer, the short way round", () => {
  assert.equal(turn(45, 100, 0), 0);
  assert.equal(turn(0, 0, 100), 90);
  assert.equal(turn(170, -100, -1) > 180, true); // past 180, not back round through 0
  assert.equal(turn(405, 1, 1), 405); // after a full turn it stays put
  assert.equal(turn(45, 0, 0), 45); // pointer dead centre: keep looking where it was
});
