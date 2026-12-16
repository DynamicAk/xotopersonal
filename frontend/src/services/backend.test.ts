import assert from "node:assert/strict";
import test from "node:test";
import { type AuthMe, ApiError, type ApplyBody, createBackend, doorFor, type ProfessionalProfile, statusLine } from "./backend.ts";
import { buildApplication, type Draft, EMPTY } from "./onboarding.ts";

// The limits below are copied from `Application` in backend/routes/professionals.py (Pydantic).
const LIMITS = { title: [1, 120], specialization: [1, 20], bio: 3000, qualifications: 30, years: [0, 80], documents: 20 } as const;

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

type Call = { url: string; init: RequestInit };
function stub(status: number, body: unknown, token: string | null = "tok") {
  const calls: Call[] = [];
  const api = createBackend({
    base: "http://api.test",
    getToken: async () => token,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch,
  });
  return { api, calls };
}

test("the application body is exactly what POST /professionals/apply accepts, inside its limits", () => {
  const body = buildApplication(companion);
  assert.deepEqual(Object.keys(body).sort(), ["bio", "qualifications", "specialization", "title", "verification_document_paths"]);
  assert.ok(body.title.length >= LIMITS.title[0] && body.title.length <= LIMITS.title[1]);
  assert.ok(body.specialization.length >= LIMITS.specialization[0] && body.specialization.length <= LIMITS.specialization[1]);
  assert.ok(body.bio.length <= LIMITS.bio);
  assert.ok(body.qualifications.length <= LIMITS.qualifications);
  assert.ok(body.verification_document_paths.length <= LIMITS.documents);
  assert.equal(body.title, "Unwind companion");
  assert.deepEqual(body.specialization, ["Music"]);
  // No client-supplied price, approval or status: the contract says none of those is authoritative.
  assert.ok(!("rate" in body) && !("approval_status" in body) && !("additional_data" in body));
});

test("applying sends a bearer token and the body, and returns the pending status", async () => {
  const { api, calls } = stub(201, { professional_id: "u1", approval_status: "pending" });
  const sent: ApplyBody = buildApplication(companion);
  const result = await api.applyAsProfessional(sent);
  assert.deepEqual(result, { professional_id: "u1", approval_status: "pending" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "http://api.test/professionals/apply");
  assert.equal(calls[0].init.method, "POST");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer tok");
  assert.equal(headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), sent);
});

test("without a token nothing leaves the browser", async () => {
  const { api, calls } = stub(200, {}, null);
  await assert.rejects(api.getMe(), (e) => e instanceof ApiError && e.status === 401);
  await assert.rejects(api.applyAsProfessional(buildApplication(companion)), (e) => e instanceof ApiError && e.status === 401);
  assert.equal(calls.length, 0);
  assert.equal(await api.hasToken(), false);
});

test("server errors keep their status and say something a person can act on", async () => {
  const cases: [number, unknown, RegExp][] = [
    [403, { detail: "Active user profile required" }, /isn’t set up/],
    [409, { detail: "Application already exists" }, /already/i],
    [403, { detail: "Role claim mismatch" }, /Sign in again/],
    [429, { detail: "slow down" }, /Too many/],
    [503, { detail: "Account service unavailable" }, /unavailable/i],
    [422, { detail: [{ loc: ["body", "bio"], msg: "too long" }] }, /not valid/],
  ];
  for (const [status, body, say] of cases) {
    const { api } = stub(status, body);
    await assert.rejects(api.applyAsProfessional(buildApplication(companion)), (e) => e instanceof ApiError && e.status === status && say.test(e.message));
  }
});

test("a role change retries once with a fresh token, and then asks to sign in again", async () => {
  const asked: boolean[] = [];
  const replies = [{ status: 403, body: { detail: "Role claim mismatch" } }, { status: 200, body: { uid: "u1", role: "professional", account_status: "active" } }];
  const api = createBackend({
    base: "http://api.test",
    getToken: async (force) => { asked.push(!!force); return force ? "fresh" : "old"; },
    fetch: (async () => { const r = replies.shift()!; return new Response(JSON.stringify(r.body), { status: r.status }); }) as typeof fetch,
  });
  assert.equal((await api.getMe()).role, "professional");
  assert.deepEqual(asked, [false, true]);

  let calls = 0;
  const stuck = createBackend({
    base: "http://api.test",
    getToken: async () => "tok",
    fetch: (async () => { calls += 1; return new Response(JSON.stringify({ detail: "Role claim mismatch" }), { status: 403 }); }) as typeof fetch,
  });
  await assert.rejects(stuck.getMe(), (e) => e instanceof ApiError && e.status === 403 && /Sign in again/.test(e.message));
  assert.equal(calls, 2);
});

test("sign-in refreshes a rejected token once before asking the user to sign in again", async () => {
  const account = { uid: "u1", role: "user", account_status: "active" };
  for (const retryStatus of [200, 401]) {
    const seen: Array<string | null> = [];
    const rejected = { detail: "Invalid or expired token" };
    const api = createBackend({
      base: "http://api.test",
      getToken: async (force) => force ? "fresh" : "expired",
      fetch: async (_url, init) => {
        seen.push(new Headers(init?.headers).get("Authorization"));
        const status = seen.length === 1 ? 401 : retryStatus;
        return Response.json(status === 401 ? rejected : account, { status });
      },
    });
    if (retryStatus === 200) assert.deepEqual(await api.initializeUser(), account);
    else await assert.rejects(api.initializeUser(), (e) => e instanceof ApiError && e.status === 401 && e.message === "Sign in again to continue.");
    assert.deepEqual(seen, ["Bearer expired", "Bearer fresh"]);
  }
});

test("availability is a PATCH of exactly that one field", async () => {
  const { api, calls } = stub(200, { status: "updated" });
  await api.setAvailability("available");
  assert.equal(calls[0].url, "http://api.test/professionals/me");
  assert.equal(calls[0].init.method, "PATCH");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { availability_status: "available" });
});

test("a call request sends the selected duration without sending a client price", async () => {
  const { api, calls } = stub(201, { service_session_id: "session-1", status: "requested" });
  await api.createSession("professional-1", "audio", 25);
  assert.equal(calls[0].url, "http://api.test/sessions");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    professional_id: "professional-1",
    session_type: "audio",
    duration_minutes: 25,
  });
});

test("Cashfree order requests include idempotency and bearer headers", async () => {
  const { api, calls } = stub(200, {
    payment_id: "payment-1",
    payment_session_id: "checkout-session",
    environment: "sandbox",
    payment_status: "pending",
  });
  await api.createPayment("session-1", "+919876543210", "e4b7f18a-2de6-4d38-9526-2a7b3bd19e24");
  assert.equal(calls[0].url, "http://api.test/sessions/session-1/payments");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer tok");
  assert.equal(headers["Content-Type"], "application/json");
  assert.equal(headers["Idempotency-Key"], "e4b7f18a-2de6-4d38-9526-2a7b3bd19e24");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { customer_phone: "+919876543210" });
});

test("a network failure becomes a retryable 503", async () => {
  const api = createBackend({ base: "http://api.test", getToken: async () => "tok", fetch: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch });
  await assert.rejects(api.getMe(), (e) => e instanceof ApiError && e.status === 503);
});

test("no application yet is null, not an error", async () => {
  const { api, calls } = stub(404, { detail: "Professional profile not found" });
  assert.equal(await api.getMyProfile(), null);
  assert.equal(calls[0].url, "http://api.test/professionals/me");
  assert.equal(calls[0].init.method ?? "GET", "GET");
});

const me = (role: AuthMe["role"]): AuthMe => ({ uid: "u1", role, account_status: "active" });
const profile = (over: Partial<ProfessionalProfile>): ProfessionalProfile => ({
  professional_id: "u1", title: "t", specialization: ["a"], bio: "b", qualifications: [], experience_years: null,
  verification_status: "verified", approval_status: "approved", availability_status: "away", is_therapist: false, ...over,
});

test("an approved companion is also role professional, so the role alone never opens the therapist door", () => {
  assert.equal(doorFor(me("professional"), profile({ is_therapist: true })), "therapist");
  assert.equal(doorFor(me("professional"), profile({ is_therapist: false })), "companion");
  assert.equal(doorFor(me("professional"), null), "member");
  assert.equal(doorFor(me("professional"), profile({ is_therapist: true, approval_status: "pending", verification_status: "pending" })), "member");
  assert.equal(doorFor(me("professional"), profile({ is_therapist: true, approval_status: "suspended" })), "member");
  // An applicant, waiting or turned down, stays a member; Account shows the status.
  assert.equal(doorFor(me("user"), profile({ approval_status: "pending", verification_status: "pending" })), "member");
  assert.equal(doorFor(me("user"), profile({ approval_status: "rejected", verification_status: "rejected" })), "member");
  assert.equal(doorFor(me("user"), null), "member");
  assert.equal(doorFor(me("admin"), null), "admin");
  // An admin who also holds a profile is still an admin.
  assert.equal(doorFor(me("admin"), profile({ is_therapist: true })), "admin");
  // A user who is not (yet) a professional never gets the therapist door, whatever the profile says.
  assert.equal(doorFor(me("user"), profile({ is_therapist: true })), "member");
});

test("profile initialization sends only the Firebase bearer token", async () => {
  const identity = me("user");
  const { api, calls } = stub(200, identity);
  assert.deepEqual(await api.initializeUser(), identity);
  assert.equal(calls[0].url, "http://api.test/users/me");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.body, undefined);
  assert.match(new Headers(calls[0].init.headers).get("Authorization") ?? "", /^Bearer /);
});

test("member profile editing uses the authenticated self endpoint", async () => {
  const profile = { ...me("user"), display_name: "Sam", phone: null, profile_completed: true };
  const { api, calls } = stub(200, profile);
  assert.deepEqual(await api.getUserProfile(), profile);
  assert.equal(calls[0].url, "http://api.test/users/me");
  const changes = { display_name: "Sam", phone: null, remove_google_photo: true };
  assert.deepEqual(await api.saveUserProfile(changes), profile);
  assert.equal(calls[1].url, calls[0].url);
  assert.equal(calls[1].init.method, "PATCH");
  assert.deepEqual(JSON.parse(String(calls[1].init.body)), changes);
  assert.match(new Headers(calls[1].init.headers).get("Authorization") ?? "", /^Bearer /);
});

test("the status line follows the backend's approval, not a local guess", () => {
  assert.match(statusLine(profile({ approval_status: "pending", verification_status: "pending" })), /in review/);
  assert.match(statusLine(profile({})), /approved/);
  assert.match(statusLine(profile({ approval_status: "rejected", verification_status: "rejected" })), /couldn’t approve/);
  assert.match(statusLine(profile({ approval_status: "suspended" })), /suspended/);
  assert.match(statusLine(null), /No application/);
});

test("a profile edit sends only the three fields PATCH /professionals/me accepts", async () => {
  const { api, calls } = stub(200, { status: "updated" });
  await api.updateProfile({ title: "Psychologist", specialization: ["Sleep"], bio: "Hello" });
  assert.equal(calls[0].url, "http://api.test/professionals/me");
  assert.equal(calls[0].init.method, "PATCH");
  assert.deepEqual(Object.keys(JSON.parse(calls[0].init.body as string)).sort(), ["bio", "specialization", "title"]);
});
