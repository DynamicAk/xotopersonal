import assert from "node:assert/strict";
import test from "node:test";
import { buildApplication, EMPTY } from "./onboarding.ts";
import { buildCompanionApplication, buildProfessionalApplication, draftKey, EMPTY_PRO, firstProblem, type ProDraft, proStepProblem, resolveProStep, restorePro } from "./application.ts";
import { filterProfessionals, NO_FILTERS } from "./professionals.ts";

const good: ProDraft = {
  ...EMPTY_PRO,
  name: "Meera Nair",
  title: "Clinical psychologist",
  years: "8",
  qualifications: ["M.Phil Clinical Psychology, NIMHANS", ""],
  council: "rci",
  registration: "A12345",
  areas: ["sleep", "Trauma"],
  bio: "I work with adults on sleep, worry and low mood. A first session is a calm conversation about what is going on and what you want from therapy.",
  languages: ["English", "Hindi"],
  declared: true,
};

test("a complete application has no problem on any screen", () => {
  assert.equal(firstProblem(good), null);
});

test("the body holds only fields a person fills in, trimmed, with the council in front of the number", () => {
  const body = buildProfessionalApplication({ ...good, name: "  Meera Nair ", qualifications: ["  M.Phil  ", "", "  "] });
  assert.deepEqual(body, {
    title: "Clinical psychologist",
    specialization: ["sleep", "Trauma"],
    bio: good.bio,
    qualifications: ["M.Phil"],
    experience_years: 8,
    verification_document_paths: [],
    applicant_type: "therapist",
    display_name: "Meera Nair",
    languages: ["English", "Hindi"],
    registration_number: "RCI A12345",
    additional_data: { mood: null, prompts: [] },
  });
  // Approval, status, rating, price and role are the server's. None of them may ever be sent.
  for (const key of ["approval_status", "verification_status", "role", "rating_average", "is_therapist", "audio_price_per_minute", "reviewed_by"]) assert.ok(!(key in body), key);
});

test("'Other' title and council are written out, never sent as the word Other", () => {
  const body = buildProfessionalApplication({ ...good, title: "Other", titleOther: " Art therapist ", council: "other", registration: "IAAT-204" });
  assert.equal(body.title, "Art therapist");
  assert.equal(body.registration_number, "Association IAAT-204");
});

test("server limits hold at the edge and fail one past it (title 120, experience 0-80, bio 3000, 30 qualifications, 20 areas)", () => {
  const edge = (patch: Partial<ProDraft>) => firstProblem({ ...good, ...patch });
  assert.equal(edge({ title: "Other", titleOther: "a".repeat(120) }), null);
  assert.ok(edge({ title: "Other", titleOther: "a".repeat(121) }));
  assert.equal(edge({ years: "0" }), null);
  assert.equal(edge({ years: "80" }), null);
  assert.ok(edge({ years: "81" }));
  assert.ok(edge({ years: "-1" }));
  assert.ok(edge({ years: "2.5" }));
  assert.ok(edge({ years: "" }));
  assert.equal(edge({ bio: "a".repeat(3000) }), null);
  assert.ok(edge({ bio: "a".repeat(3001) }));
  assert.ok(edge({ bio: "too short" }));
  assert.equal(edge({ qualifications: Array.from({ length: 30 }, (_, i) => `Qualification ${i}`) }), null);
  assert.ok(edge({ qualifications: Array.from({ length: 31 }, (_, i) => `Qualification ${i}`) }));
  assert.ok(edge({ qualifications: ["", "  "] }));
  assert.ok(edge({ areas: [] }));
  assert.ok(edge({ areas: Array.from({ length: 9 }, (_, i) => `Area ${i}`) }));
});

test("length is counted in characters, as the server does, so emoji and Hindi are not over-counted", () => {
  assert.equal(firstProblem({ ...good, title: "Other", titleOther: "🙂".repeat(120) }), null);
  assert.equal(firstProblem({ ...good, name: "मीरा नायर" }), null);
});

test("each screen reports only its own problem, in words", () => {
  assert.match(proStepProblem("practice", { ...good, name: "M" }), /name/i);
  assert.match(proStepProblem("practice", { ...good, title: "" }), /title/i);
  assert.match(proStepProblem("credentials", { ...good, council: "" }), /council|body/i);
  assert.match(proStepProblem("credentials", { ...good, registration: "1" }), /registration/i);
  assert.match(proStepProblem("credentials", { ...good, registration: "ab<script>" }), /registration/i);
  assert.match(proStepProblem("areas", { ...good, areas: [] }), /at least one/i);
  assert.match(proStepProblem("about", { ...good, languages: [] }), /language/i);
  assert.match(proStepProblem("send", { ...good, declared: false }), /tick/i);
  assert.equal(proStepProblem("documents", EMPTY_PRO), "");
});

test("firstProblem points at the first screen that still needs something", () => {
  assert.deepEqual(firstProblem(EMPTY_PRO)?.step, "practice");
  assert.deepEqual(firstProblem({ ...good, areas: [] })?.step, "areas");
  assert.deepEqual(firstProblem({ ...good, declared: false })?.step, "send");
});

test("the six common areas are stored as the ids the member-side filter compares, so an approved professional is findable", () => {
  const body = buildProfessionalApplication({ ...good, areas: ["sleep", "worry"] });
  const found = filterProfessionals(
    [{ name: "Meera", qualification: "", languages: [], concerns: body.specialization, modes: [], availableNow: false }],
    { ...NO_FILTERS, concerns: ["sleep"] },
  );
  assert.equal(found.length, 1);
});

test("a companion's body is the existing one, plus the extra fields, and the existing body is untouched", () => {
  const companion = { ...EMPTY, as: "companion" as const, name: "Ira", vibe: "unwind" as const, about: "Rain, chai and slow talk. Good company for a quiet evening.", prompts: [["Ask me about…", "The song you keep replaying this month."], ["I listen best when…", "You start in the middle of the story."]] as [string, string][], interests: ["Music"], languages: ["English"], promise: true };
  const base = buildApplication(companion);
  assert.deepEqual(Object.keys(base).sort(), ["bio", "qualifications", "specialization", "title", "verification_document_paths"]);
  const body = buildCompanionApplication(companion);
  const extra = { applicant_type: undefined, display_name: undefined, languages: undefined, registration_number: undefined, additional_data: undefined };
  assert.deepEqual({ ...body, ...extra }, { ...base, ...extra });
  assert.equal(body.applicant_type, "companion");
  assert.equal(body.display_name, "Ira");
  assert.deepEqual(body.languages, ["English"]);
  assert.deepEqual(body.additional_data, { mood: "unwind", prompts: [{ question: "Ask me about…", answer: "The song you keep replaying this month." }, { question: "I listen best when…", answer: "You start in the middle of the story." }] });
  // A companion holds no registration: null is the backend's default, and the form never asks.
  assert.equal(body.registration_number, null);
});

test("a companion's prompts keep only complete pairs, at most two", () => {
  const base = { ...EMPTY, as: "companion" as const, name: "Ira", vibe: "" as const, languages: [] };
  const body = buildCompanionApplication({ ...base, prompts: [["Ask me about…", ""], ["I’m good at…", "Listening."]] as [string, string][] });
  assert.deepEqual(body.additional_data, { mood: null, prompts: [{ question: "I’m good at…", answer: "Listening." }] });
  assert.deepEqual(body.languages, []);
  assert.ok((buildCompanionApplication({ ...base, prompts: [["a", "b"], ["c", "d"], ["e", "f"]] as [string, string][] }).additional_data as { prompts: unknown[] }).prompts.length <= 2);
});

test("a saved draft from a broken or older version is repaired, never trusted", () => {
  assert.deepEqual(restorePro(null), EMPTY_PRO);
  assert.deepEqual(restorePro("nonsense"), EMPTY_PRO);
  const repaired = restorePro({ name: 5, years: 7, qualifications: "x", areas: [1, "sleep"], council: "mars", declared: "yes", bio: "b".repeat(5000) });
  assert.equal(repaired.name, "");
  assert.equal(repaired.years, "");
  assert.deepEqual(repaired.qualifications, [""]);
  assert.deepEqual(repaired.areas, ["sleep"]);
  assert.equal(repaired.council, "");
  assert.equal(repaired.declared, false);
  assert.equal(repaired.bio.length, 3000);
});

test("drafts are kept per account, so a shared browser never shows one person's answers to the next", () => {
  assert.notEqual(draftKey("pro", "uid-a"), draftKey("pro", "uid-b"));
  assert.notEqual(draftKey("pro", "uid-a"), draftKey("companion", "uid-a"));
  assert.match(draftKey("pro", "uid-a"), /^apply-pro\./);
});

test("a typed or stale address cannot skip a screen that still needs an answer", () => {
  assert.equal(resolveProStep("send", EMPTY_PRO), "practice");
  assert.equal(resolveProStep("", good), "practice");
  assert.equal(resolveProStep("nonsense", good), "practice");
  assert.equal(resolveProStep("documents", good), "documents");
  assert.equal(resolveProStep("send", { ...good, areas: [] }), "areas");
  assert.equal(resolveProStep("credentials", EMPTY_PRO), "practice");
});
