import assert from "node:assert/strict";
import { test } from "node:test";
import { safeNext } from "./user.ts";

test("next only follows same-site paths", () => {
  assert.equal(safeNext("/therapy/request/p1", "/x"), "/therapy/request/p1");
  for (const bad of [null, "", "https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)"]) {
    assert.equal(safeNext(bad, "/x"), "/x", String(bad));
  }
});
