import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_PRICING, type PricingDraft, pricingBody, pricingFrom, pricingKept, pricingProblem, RUPEES_MAX } from "./pricing.ts";

const both: PricingDraft = { model: "per_minute", audio: { on: true, rupees: "900" }, video: { on: true, rupees: "1200" } };

test("per-minute rates go out as integer paise under the schema's names, only for the chosen model", () => {
  assert.deepEqual(pricingBody(both), { pricing_model: "per_minute", audio_call_enabled: true, video_call_enabled: true, audio_price_per_minute: 90000, video_price_per_minute: 120000 });
});

test("fixed prices use the fixed fields, and a mode that is off sends its flag and a null price", () => {
  const body = pricingBody({ model: "fixed_price", audio: { on: true, rupees: "700" }, video: { on: false, rupees: "999" } });
  assert.deepEqual(body, { pricing_model: "fixed_price", audio_call_enabled: true, video_call_enabled: false, audio_fixed_price: 70000, video_fixed_price: null });
});

test("a price is never a float, whatever was typed", () => {
  for (const rupees of ["1", "50000", "0900"]) {
    const body = pricingBody({ ...both, audio: { on: true, rupees } });
    assert.ok(Number.isInteger(body.audio_price_per_minute));
  }
});

test("what is wrong is said in words: no mode, blank, zero, too high, decimals, signs, exponents", () => {
  assert.match(pricingProblem(EMPTY_PRICING), /at least one/i);
  assert.equal(pricingProblem(both), "");
  assert.equal(pricingProblem({ ...both, audio: { on: true, rupees: "1" } }), "");
  assert.equal(pricingProblem({ ...both, audio: { on: true, rupees: String(RUPEES_MAX) } }), "");
  for (const rupees of ["", " ", "0", "00", String(RUPEES_MAX + 1), "12.5", "-5", "1e3", "abc", "9".repeat(12)]) {
    assert.match(pricingProblem({ ...both, audio: { on: true, rupees } }), /voice/i, JSON.stringify(rupees));
  }
  assert.match(pricingProblem({ ...both, video: { on: true, rupees: "" } }), /video/i);
  // A mode that is off is not checked.
  assert.equal(pricingProblem({ ...both, video: { on: false, rupees: "junk" } }), "");
});

test("the stored profile is read back into the editor, per model", () => {
  const d = pricingFrom({ pricing_model: "fixed_price", audio_call_enabled: true, video_call_enabled: false, audio_fixed_price: 70000, video_fixed_price: null });
  assert.deepEqual(d, { model: "fixed_price", audio: { on: true, rupees: "700" }, video: { on: false, rupees: "" } });
  assert.deepEqual(pricingFrom({}), EMPTY_PRICING);
  assert.deepEqual(pricingBody(pricingFrom({ pricing_model: "per_minute", audio_call_enabled: true, video_call_enabled: true, audio_price_per_minute: 90000, video_price_per_minute: 120000 })), pricingBody(both));
});

test("saving is only believed when the server's own answer shows it", () => {
  const sent = pricingBody(both);
  assert.equal(pricingKept(sent, { ...sent }), true);
  // The backend ignores keys it does not know and still says "updated": nothing stuck.
  assert.equal(pricingKept(sent, {}), false);
  assert.equal(pricingKept(sent, { ...sent, audio_price_per_minute: 80000 }), false);
  assert.equal(pricingKept(sent, { ...sent, video_call_enabled: false }), false);
  // A price that is null on our side may be absent on theirs.
  const off = pricingBody({ model: "per_minute", audio: { on: true, rupees: "500" }, video: { on: false, rupees: "" } });
  assert.equal(pricingKept(off, { pricing_model: "per_minute", audio_call_enabled: true, video_call_enabled: false, audio_price_per_minute: 50000 }), true);
});
