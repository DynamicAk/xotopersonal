import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizePhone } from "./auth.ts";

test("accepts the ways people type an Indian mobile number", () => {
  for (const input of ["9876543210", "98765 43210", "+91 98765-43210", "919876543210", "098765 43210"]) {
    assert.equal(normalizePhone(input), "9876543210", input);
  }
  // A number that itself starts with 91 is not mistaken for a country code.
  assert.equal(normalizePhone("9123456789"), "9123456789");
});

test("rejects anything else", () => {
  for (const input of ["", "12345", "5876543210", "98765432101", "abcdefghij"]) {
    assert.equal(normalizePhone(input), null, input);
  }
});
