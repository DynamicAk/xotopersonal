import assert from "node:assert/strict";
import { test } from "node:test";
import { directoryProfessional, filterProfessionals, listProfessionals, NO_FILTERS } from "./professionals.ts";

const all = await listProfessionals();
const ids = (f: Partial<typeof NO_FILTERS>) => filterProfessionals(all, { ...NO_FILTERS, ...f }).map((p) => p.id);

test("no filters keeps everyone, available now first", () => {
  assert.deepEqual(ids({}), ["p1", "p2", "p3", "p4", "p5"]);
});

test("any match inside a group, every group must match, order kept", () => {
  assert.deepEqual(ids({ concerns: ["grief", "sleep"] }), ["p1", "p3", "p4", "p5"]);
  assert.deepEqual(ids({ concerns: ["grief", "sleep"], modes: ["voice"], availableNow: true }), ["p1", "p4"]);
  assert.deepEqual(ids({ query: " tamil " }), ["p4"]);
  assert.deepEqual(ids({ languages: ["Urdu"], modes: ["voice"] }), []);
});

test("directory mapping preserves paise, price model, and enabled modes", () => {
  const therapist = directoryProfessional({
    professional_id: "uid", display_name: null, title: "Counsellor", bio: null,
    qualifications: null, specialization: ["sleep"], registration_number: null,
    languages: ["English"], audio_call_enabled: true, video_call_enabled: true,
    rates: { audio: { amount_paise: 125050, model: "per_minute" }, video: { amount_paise: 80000, model: "fixed_price" } },
  });
  assert.equal(therapist.name, "Counsellor");
  assert.deepEqual(therapist.prices, ["Voice ₹1,250.5/min", "Video ₹800 fixed"]);
  assert.deepEqual(therapist.modes, ["voice", "video"]);
  assert.equal(therapist.availableNow, false);
  assert.deepEqual(filterProfessionals([therapist], { ...NO_FILTERS, languages: ["english"] }), [therapist]);
});
