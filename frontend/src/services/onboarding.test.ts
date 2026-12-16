import assert from "node:assert/strict";
import test from "node:test";
import { buildApplication, type Draft, EMPTY, hidesProfessionals, matchPeople, memberLanding, missing, resolveStep, restore, stepsFor, TITLE_MAX } from "./onboarding.ts";

const companion: Draft = {
  ...EMPTY,
  as: "companion",
  name: "Ira",
  vibe: "unwind",
  about: "Rain, chai and slow talk. Good company for a quiet evening.",
  prompts: [["Ask me about…", "The song you keep replaying this month."], ["I listen best when…", "You start in the middle of the story."]],
  interests: ["Music"],
  languages: ["English"],
  promise: true,
};

test("a step typed into the address cannot skip the front door", () => {
  assert.equal(resolveStep("talk", "how", false), "role");
  assert.equal(resolveStep("talk", "how", false, { ...EMPTY, as: "member" }), "account");
  assert.equal(resolveStep("talk", "role", false, { ...EMPTY, as: "member" }), "role");
  // Picking a role does not move on by itself: Continue does.
  assert.equal(resolveStep("talk", "", false, { ...EMPTY, as: "member" }), "role");
  assert.equal(resolveStep("talk", "how", true), "name");
  assert.equal(resolveStep("talk", "account", true), "name");
  assert.equal(resolveStep("talk", "bogus", true), "name");
  assert.equal(resolveStep("match", "matches", false), "matches");
});

test("a signed-in member reaches a later step once the name and what they want are given", () => {
  const sam: Draft = { ...EMPTY, as: "member", name: "Sam", want: "professional" };
  assert.equal(resolveStep("talk", "how", true, sam), "how");
  assert.equal(resolveStep("talk", "how", true, { ...sam, want: "" }), "want");
  assert.equal(resolveStep("talk", "matches", true, { ...sam, name: "S" }), "name");
});

test("someone who wants a companion skips the therapy questions", () => {
  assert.deepEqual(stepsFor("friend", true), ["name", "want", "topics"]);
  assert.deepEqual(stepsFor("talk", true), ["name", "want", "mind", "language", "how", "topics", "matches"]);
  assert.notEqual(missing("want", EMPTY), "");
  assert.equal(missing("want", { ...EMPTY, want: "companion" }), "");
  assert.equal(resolveStep("friend", "topics", true, { ...EMPTY, as: "member", name: "Sam", want: "companion" }), "topics");
});

test("the companion path opens in order and cannot jump to the end", () => {
  assert.deepEqual(stepsFor("companion", true), ["name", "vibe", "about", "prompts", "topics", "preview", "done"]);
  assert.equal(resolveStep("companion", "preview", true, { ...companion, about: "" }), "about");
  assert.equal(resolveStep("companion", "preview", true, companion), "preview");
  assert.equal(resolveStep("companion", "done", true, companion), "preview");
  assert.equal(resolveStep("companion", "done", true, companion, true), "done");
  // An application the backend already holds (sent from another device) needs no answers in this browser.
  assert.equal(resolveStep("companion", "done", true, EMPTY, true), "done");
  assert.equal(resolveStep("companion", "done", true, EMPTY, false), "name");
});

test("every required answer says what is missing", () => {
  assert.equal(missing("name", companion), "");
  assert.notEqual(missing("name", { ...companion, name: " I " }), "");
  assert.notEqual(missing("vibe", { ...companion, vibe: "" }), "");
  assert.notEqual(missing("about", { ...companion, about: "Hi there" }), "");
  assert.notEqual(missing("prompts", { ...companion, prompts: [["Ask me about…", ""], ["I listen best when…", "x"]] }), "");
  assert.notEqual(missing("prompts", { ...companion, prompts: [["Ask me about…", "One long answer here."], ["Ask me about…", "Another long answer."]] }), "");
  assert.notEqual(missing("topics", { ...companion, interests: [] }), "");
  assert.notEqual(missing("topics", { ...companion, languages: [] }), "");
  assert.equal(missing("topics", { ...EMPTY, as: "member" }), "");
  assert.notEqual(missing("preview", { ...companion, promise: false }), "");
});

test("answers narrow who is suggested", () => {
  assert.equal(matchPeople(EMPTY).length, 5);
  const sleep = matchPeople({ ...EMPTY, concerns: ["sleep"] });
  assert.ok(sleep.length > 0 && sleep.every((p) => p.concerns.includes("sleep")));
  assert.ok(matchPeople({ ...EMPTY, mode: "video" }).every((p) => p.modes.includes("video")));
});

test("a draft saved by an older version keeps only what still exists", () => {
  const old = { concerns: ["sleep"], mode: "text", dob: "2000-01-01" };
  assert.deepEqual(restore(old), { ...EMPTY, concerns: ["sleep"] });
  assert.equal(restore({ mode: "video" }).mode, "video");
  assert.deepEqual(restore({}), EMPTY);
  assert.deepEqual(restore({ as: "admin", vibe: "rage", prompts: "x", name: 4, want: "both", rate: 9 } as never), EMPTY);
  assert.equal(restore({ want: "companion" }).want, "companion");
});

test("the title always fits the backend's limit", () => {
  const a = buildApplication(companion);
  assert.ok(a.title.length >= 1 && a.title.length <= TITLE_MAX);
});

test("a member who signs in lands on Home, unless they were sent somewhere on purpose", () => {
  assert.equal(memberLanding(null), "/therapy/home");
  assert.equal(memberLanding("/therapy/p/3"), "/therapy/p/3");
  assert.equal(memberLanding("//evil.example"), "/therapy/home");
  assert.equal(memberLanding("https://evil.example"), "/therapy/home");
});

test("a member who chose companions is not shown the professionals list by default", () => {
  assert.equal(hidesProfessionals("companion"), true);
  assert.equal(hidesProfessionals("professional"), false);
  assert.equal(hidesProfessionals(""), false);
});
