import assert from "node:assert/strict";
import test from "node:test";
import { type AdminApplication, appliedOn, classifyReview, classifySync, companionDetails, countsFrom, isMissing, kindOf, loadApplications, matches, queue, REASON_MAX, reasonProblem, reviewBody, toUsers, typeChangeProblem } from "./admin.ts";
import { ApiError } from "./backend.ts";

test("a reason is required for both decisions, 1 to 1000 characters, counted as the server counts", () => {
  assert.match(reasonProblem(""), /reason/i);
  assert.match(reasonProblem("   "), /reason/i);
  assert.equal(reasonProblem("Registration checked."), "");
  assert.equal(reasonProblem("a".repeat(REASON_MAX)), "");
  assert.match(reasonProblem("a".repeat(REASON_MAX + 1)), /1,?000/);
  assert.equal(reasonProblem("🙂".repeat(REASON_MAX)), "");
});

test("the review body is the decision and the trimmed reason, nothing else", () => {
  assert.deepEqual(reviewBody("approve", "  Registration checked.  "), { decision: "approve", reason: "Registration checked." });
  assert.deepEqual(Object.keys(reviewBody("reject", "x")).sort(), ["decision", "reason"]);
});

const err = (status: number, detail?: string) => new ApiError(status, "message", detail);

test("every answer to a review is classified, and a 503 that says the review was saved is not a failure", () => {
  assert.equal(classifyReview(null).kind, "done");
  assert.equal(classifyReview(err(503, "Review saved; role synchronization required. Use admin sync endpoint.")).kind, "needs-sync");
  assert.equal(classifyReview(err(409, "Application already reviewed")).kind, "already");
  assert.equal(classifyReview(err(404, "Applicant not found")).kind, "already");
  const ineligible = classifyReview(err(409, "Applicant account is not eligible"));
  assert.equal(ineligible.kind, "blocked");
  assert.match((ineligible as { message: string }).message, /not eligible/i);
  const self = classifyReview(err(400, "Invalid applicant"));
  assert.equal(self.kind, "blocked");
  assert.match((self as { message: string }).message, /own|another admin/i);
  assert.equal(classifyReview(err(401)).kind, "gate");
  assert.equal(classifyReview(err(403)).kind, "gate");
  // A plain outage is a failure that is safe to retry; the review was not written.
  assert.equal(classifyReview(err(503)).kind, "failed");
  assert.equal(classifyReview(err(500)).kind, "failed");
  assert.equal(classifyReview(new Error("boom")).kind, "failed");
});

test("syncing access is done, refused with the server's reason, or failed", () => {
  assert.equal(classifySync(null).kind, "done");
  assert.equal(classifySync(err(409, "Approved active professional required")).kind, "blocked");
  assert.equal(classifySync(err(403)).kind, "gate");
  assert.equal(classifySync(err(503)).kind, "failed");
});

test("a date is shown only when it can be read", () => {
  assert.match(appliedOn("2026-12-08T10:30:00Z"), /8 Dec 2026|Dec 8, 2026/);
  for (const bad of [undefined, null, "", "soon", 12, {}, { seconds: "x" }]) assert.equal(appliedOn(bad), "", String(bad));
  assert.match(appliedOn({ seconds: 1796725800 }), /2026/);
});

test("the queue lists the oldest first, keeps unreadable dates in place, and drops items with no id", () => {
  const items = [
    { professional_id: "c", created_at: "2026-12-09T00:00:00Z" },
    { professional_id: "a", created_at: "2026-12-01T00:00:00Z" },
    { professional_id: "x" },
    { professional_id: "b", created_at: "2026-12-05T00:00:00Z" },
    { title: "no id" },
    null,
  ] as unknown[];
  assert.deepEqual(queue(items).map((i) => i.professional_id), ["a", "b", "c", "x"]);
  assert.deepEqual(queue([]), []);
  assert.deepEqual(queue(undefined as unknown as unknown[]), []);
});


const app = (over: Partial<AdminApplication>): AdminApplication => ({ professional_id: "u1", ...over });

test("counts come from the server when it sends them, else from the list, and say which", () => {
  assert.deepEqual(countsFrom([], { total: 9, pending: 4, approved: 3, rejected: 2 }), { total: 9, pending: 4, approved: 3, rejected: 2, exact: true });
  const items = [app({ approval_status: "pending" }), app({ approval_status: "approved" }), app({ approval_status: "approved" }), app({ approval_status: "rejected" }), app({ approval_status: "suspended" })];
  assert.deepEqual(countsFrom(items, undefined), { total: 5, pending: 1, approved: 2, rejected: 1, exact: true });
  // A list that hit its cap may be hiding more, so its tally is not exact.
  assert.equal(countsFrom(Array.from({ length: 100 }, () => app({ approval_status: "pending" })), undefined).exact, false);
  // Nonsense from the server is not trusted.
  assert.equal(countsFrom(items, { total: "x" } as never).total, 5);
  assert.equal(countsFrom(items, { total: -1, pending: 0, approved: 0, rejected: 0 }).total, 5);
});

test("search looks at name, title, id, email, registration and area names, ignoring case and blanks", () => {
  const a = app({ display_name: "Meera Nair", title: "Clinical psychologist", professional_id: "uid-123", specialization: ["sleep"], registration_number: "RCI A12345", email: "meera@example.com" } as Partial<AdminApplication>);
  for (const q of ["meera", "CLINICAL", "uid-123", "a12345", "example.com", "sleep", "  meera  ", ""]) assert.equal(matches(a, q), true, q);
  assert.equal(matches(a, "zzz"), false);
  assert.equal(matches(app({}), "anything"), false);
  assert.equal(matches(app({}), ""), true);
});

test("the kind is named only when the server says it", () => {
  assert.equal(kindOf(app({ applicant_type: "therapist" })), "Registered professional");
  assert.equal(kindOf(app({ applicant_type: "companion" })), "Companion");
  assert.equal(kindOf(app({})), "");
});

test("a route the server does not have yet is told apart from a real failure", () => {
  assert.equal(isMissing(new ApiError(404, "m", "Not Found")), true);
  assert.equal(isMissing(new ApiError(405, "m", "Method Not Allowed")), true);
  // A route that exists and says the applicant is not there is not a missing route.
  assert.equal(isMissing(new ApiError(404, "m", "Applicant not found")), false);
  assert.equal(isMissing(new ApiError(403, "m")), false);
  assert.equal(isMissing(new ApiError(503, "m")), false);
  assert.equal(isMissing(new Error("x")), false);
});

test("applications load from the full list, or fall back to the pending list and say it is partial", async () => {
  const calls: string[] = [];
  const full = { listApplications: async (s?: string) => { calls.push(`full:${s ?? ""}`); return { items: [{ professional_id: "a" }, { nope: 1 }], counts: { total: 2, pending: 1, approved: 1, rejected: 0 } }; }, listPending: async () => ({ items: [] }) };
  const r = await loadApplications(full, "pending");
  assert.deepEqual(r.items.map((i) => i.professional_id), ["a"]);
  assert.equal(r.partial, false);
  assert.equal(r.counts?.total, 2);
  assert.deepEqual(calls, ["full:pending"]);

  const old = { listApplications: async () => { throw new ApiError(404, "m", "Not Found"); }, listPending: async () => ({ items: [{ professional_id: "p", approval_status: "pending" }] }) };
  const all = await loadApplications(old, undefined);
  assert.equal(all.partial, true);
  assert.deepEqual(all.items.map((i) => i.professional_id), ["p"]);
  assert.equal(all.counts, undefined);
  // The old route can only ever answer "pending".
  assert.deepEqual((await loadApplications(old, "approved")).items, []);
  // A real failure is not hidden by the fallback.
  const broken = { listApplications: async () => { throw new ApiError(503, "down"); }, listPending: old.listPending };
  await assert.rejects(() => loadApplications(broken, undefined));
});

test("users keep only entries with an id, and say nothing about fields the server left out", () => {
  const users = toUsers([{ uid: "a", role: "admin", account_status: "active", email: "a@x.com" }, { uid: "b" }, { role: "user" }, null, "x"]);
  assert.deepEqual(users.map((u) => u.uid), ["a", "b"]);
  assert.equal(users[1].role, undefined);
  assert.deepEqual(toUsers(undefined as never), []);
  // The users collection stores `user_id`, so a raw document works as it is.
  assert.deepEqual(toUsers([{ user_id: "c", role: "user", account_status: "active" }]).map((u) => u.uid), ["c"]);
});

test("changing the applicant type needs a different type and the applicant's consent", () => {
  assert.equal(typeChangeProblem("therapist", "companion", true), "");
  assert.match(typeChangeProblem("therapist", "companion", false), /agree|consent/i);
  assert.match(typeChangeProblem("therapist", "therapist", true), /already/i);
  assert.match(typeChangeProblem(undefined, "companion", true), /type/i);
});


test("a companion's mood and prompts are read defensively", () => {
  const d = companionDetails(app({ additional_data: { mood: "unwind", prompts: [{ question: "Ask me about…", answer: "Music" }, { question: "x", answer: "  " }, { question: 1, answer: "y" }, null] } }));
  assert.equal(d.prompts.length, 1);
  assert.equal(d.prompts[0].answer, "Music");
  assert.ok(d.mood && d.mood !== "unwind"); // a label, not the id
  assert.deepEqual(companionDetails(app({})), { mood: "", prompts: [] });
  assert.deepEqual(companionDetails(app({ additional_data: "junk" })), { mood: "", prompts: [] });
});
