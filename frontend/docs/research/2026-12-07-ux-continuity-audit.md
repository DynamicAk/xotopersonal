# UX continuity audit (7 Dec 2026)

Findings from a route map and persona walk, checked against the teammate's backend. Nothing here is fixed yet except where a line says so. Ask before fixing.

## How this was done, and what it does not cover

Done: every internal link and redirect in `src` mapped; five personas walked through each entry point in code; three flows exercised in the browser at 390x844 (returning member sign-in, new member choosing companions, a companion chooser opening `/people`); every finding checked against the backend sources below.

Not done: the Impeccable `critique` and `audit` passes (visual, accessibility, performance), real-device testing, and any test against the real backend (no Firebase credentials). Treat this as the continuity pass. Run the visual passes next.

## Backend sources used, and their order of authority

1. The route code (`backend/routes/*.py`, `main.py`), because it is what runs.
2. `backend/API_CONTRACTS.md` v2.0 and `backend/schema.json` V7, the design. The contract says it is "developer-approved, team/client reconciliation pending" and that only `/health` and `/auth/health` are implemented and tested.

Where they disagree the audit says so (section C) instead of picking one silently.

## Personas

Signed-out visitor, member who chose companions, member who chose professional counselling, companion applicant (role `user`, application pending), approved companion (role `professional`, `is_therapist` false), approved therapist (role `professional`, `is_therapist` true).

## A. Findings, ranked

### P1: breaks the journey or will break when the backend is wired

**A1. The two worlds are only separated by a field the contract does not document.**
Backend: companions and therapists are both `professional_profiles`; the only difference is `is_therapist` (`schema.json:39`, returned by `GET /professionals`, `professionals.py:30-34`). `API_CONTRACTS.md` never mentions it, and `GET /professionals` has no filter for it (parameters are `limit`, `cursor` only).
Frontend: mock lists are already separate, so today `/people` shows therapists and `/friends` shows companions. Once the real list is wired, both come from one endpoint. Filtering client-side over a paginated list (limit 1 to 100) will show gaps and leak the wrong kind, which is the exact complaint that started this audit.
Fix: ask for `?is_therapist=true|false` on `GET /professionals`. Until then, filter in `services/` on the field and never in a screen.

**A2. An approved companion has nowhere to go.**
Backend: an approved companion is role `professional`; `PATCH /professionals/me` (availability, public fields) and `PATCH /presence/me` exist in code.
Frontend: after sign-in the door is `companion`; the only screens are the application status page, or the member greeting (`/welcome`) which offers them member actions. There is no availability switch, no inbox, no profile edit.
Fix: a small companion home (status, availability on or off, sign out) against the two routes that exist. Rates stay out until the pricing policy is decided.

**A3. No account or sign-out outside the therapy world.**
Frontend: `Sign out` and the phone number live only in `/therapy/me` (`Account.tsx:97`). A companion chooser sees neither on any `/friends` screen and has no link to it.
Backend: sign-out is a Firebase client action, so it needs no route; `GET/PATCH /users/me` are proposed (not implemented) for profile data.
Fix: one account menu in the shared header that works in both worlds.

**A4. Companion chat never asks who you are.**
Frontend: `SayHiSheet`, `Deck` and `ChatRoom` contain no sign-in check.
Backend contract: a Bearer token on every request; `POST /conversations` needs an active user.
Fix: gate "Say hi" behind sign-in with `next` back to the same companion. Today it works only because everything is a demo.

**A5. A refused or rejected applicant is stuck.**
Backend: `POST /professionals/apply` creates the document with `create()`, so any second call returns `409 Application already exists` (`professionals.py:55-58`). Neither the contract nor the code describes re-applying after `rejected`.
Frontend: the status line says "The Xoto team will be in touch" and offers nothing else, which is honest but a dead end.
Fix: decide with the teammate whether rejection allows a new application. Frontend waits on that.

**A6. After approval, the first calls can fail with 403.**
Backend: `current_user` returns `403 Role claim mismatch` if the token's role claim differs from the stored role (`auth.py:28-29`). Approval writes the new role and sets the custom claim itself (`review_application`); `/professionals/admin/{uid}/sync-role` is only the recovery when that step fails (a `503`). Either way, the applicant's existing ID token still carries the old role until it is refreshed.
Frontend: an approved applicant who signs in on the same session will hit 403 on `/auth/me`. `backend.ts` currently shows "This account can't do that."
Fix (done in this change): that case now says "Your account changed. Sign in again." The token seam must also force a refresh (`getIdToken(true)`) when it sees this 403, once Firebase is wired.

### P2: confusing or inconsistent

**A7. One list, four names.** The professionals list is "People" (route, tab, page title), "Professionals" (header), "Find someone to talk to" (page heading and home button) and "Find someone" (empty sessions). The contract's word is professional. "Companions" must not be called professionals in copy, even though the backend stores them as professional profiles.
Fix: rename the tab, title and heading to Professionals; reserve "professional" for therapists in copy.

**A8. The landing page ignores sign-in.** A signed-in member still sees "Sign in" and "Get started", and on phones the header hides "Sign in" altogether (`max-lg:hidden`). Signed-in people should see where they are going (greeting or their world).

**A9. The crisis page shows a world link.** `/support` sits in the shared shell, so a companion chooser sees "Professionals" in its header. It should be neutral like `/welcome`.

**A10. The choice is local only.** `want` lives in this browser. The contract has no preference field (`POST /users/me` takes `display_name`). On a new device the member sees the greeting again (fine), but landing links and direct visits to `/friends` never record the choice, so `/people` shows therapists to someone who has only browsed companions. Fix: record the choice from the landing links as well; accept that it is per device until the backend adds a field.

**A11. The greeting is shown to people it is not for.** `/welcome` offers member actions to therapists and companion applicants who open it. It should check the door (`doorFor` in `backend.ts`) and send them to their own page.

**A12. Prices promised by the UI do not exist in the contract.**
Frontend copy: "first minute free, then each minute you start is charged".
Contract: 50 free user messages per conversation, with paid chat after that on an entitlement that is "definition pending"; billing by connected seconds applies to sessions (chat, audio, video). The two chat models are not reconciled, and prices are "not client-authoritative". The frontend rule "one price, same on card, profile and button" cannot be met until this is decided.
Also: the contract uses integer paise; the mocks use whole rupees. Convert once, in `services/`.

**A13. Error states are modelled for one feature.** The contract defines 400, 401, 403, 404, 409, 422, 429 and 503. `backend.ts` maps them for the professional routes only. There is no screen for a suspended account (`403`, account not active), for rate limiting, or for the service being down on the companion and therapy screens. The project rule is that every async screen has loading, error, offline and busy states.

### P3: polish

**A14.** `/welcome` on desktop is a narrow column with a lot of empty space. Fine for now.
**A15.** The age confirmation is a local flag. The contract expects consent records (`POST /consents`, `consent_type`, `policy_version`) and lists "adult eligibility" as pending. Plan the swap; no change now.
**A16.** The greeting always asks, even for someone who chose last time. Could highlight the last choice.

## B. Status of every finding (updated after the fixes)

Fixed means done in the frontend and checked in the browser, or covered by a unit test. Blocked means the frontend cannot finish it without a decision or a change in the backend. Nothing marked blocked was guessed at.

| # | Finding | Status |
|---|---|---|
| A1 | `is_therapist` filter | **Blocked on the backend.** `GET /professionals` has no filter and no screen calls the real list yet, so nothing was added. Write the filter in `services/` when the list is wired, and ask for `?is_therapist=`. |
| A2 | Approved companion has no home | **Fixed.** New `/companion` page: application status, and for an approved profile an availability switch (`PATCH /professionals/me`). Demo mode is labelled and fakes no call. Checked against the stand-in server. No rates (pricing is undecided). |
| A3 | No account or sign-out outside therapy | **Fixed.** "Account" (or "Sign in") in the shared header, a shared `/account` page. |
| A4 | Companion chat never asks who you are | **Fixed.** Signed out, Say hi becomes "Sign in to say hi" and returns to the deck; opening a chat URL signed out goes to sign-in. `ChatRoom.tsx` is untouched. |
| A5 | Rejected applicant is stuck | **Blocked on a backend decision** (re-apply after rejection). The 409 is handled. |
| A6 | 403 role-claim mismatch after approval | **Fixed.** One retry with a refreshed token, then "Sign in again". Unit-tested. The refresh itself works once Firebase is wired. |
| A7 | One list, four names | **Fixed.** Professionals everywhere (tab, title, heading, buttons). "Me" became "Account". |
| A8 | Landing ignores sign-in | **Fixed.** Signed-in people see "Account" and "Continue". **Partial:** "Sign in" stays desktop-only because it does not fit beside "Urgent help" on a phone; on phones "Get started" opens the same phone sign-in. |
| A9 | `/support` shows a world link | **Fixed.** `/support`, `/welcome`, `/account` and `/companion` show no world link. |
| A10 | Choice is local and passive | **Fixed.** The choice is now recorded from every explicit click (landing buttons, cards and the mood picker, the greeting, onboarding, the gate). Opening a page records nothing, because that would reverse the bug. Still per device until the backend adds a field. |
| A11 | Greeting shown to the wrong people | **Fixed.** Therapists and companions are sent to their own home. |
| A12 | Prices the contract does not support; paise | **Blocked on a decision** (50 free messages versus a free first minute, and who sets prices). The paise conversion waits until prices come from the backend. |
| A13 | Error states | **Not changed.** Only the onboarding screens call the backend and they map every status. New screens for calls that do not exist yet would be guesses. Revisit when the lists and chat are wired. |
| A14 | Desktop greeting | **Fixed.** Two columns on large screens. |
| A15 | Consent records | **Blocked.** `POST /consents` is not implemented. |
| A16 | Greeting ignores last choice | **Fixed.** "Your last choice" is marked. |

Also fixed on the way: the local session role is now synchronised wherever the door is looked up, so a therapist who reaches their home through the greeting is not refused by the dashboard.

## C. Problems in the teammate's docs and code

Not edited. They belong to the backend owner; the frontend works around them as noted.

1. **The contract says only `/health` and `/auth/health` are implemented, but much more runs.** The code mounts `/auth/me`, `/auth/admin-check`, `/professionals` (`apply`, `me` GET and PATCH, list, `admin/pending`, `admin/{uid}/review`, `admin/{uid}/sync-role`), `/presence/{uid}`, `/presence/me` and the `/chat/*` test routes. Most of these are missing from the contract, and none has a test.
2. **Paths differ.** The contract lists `POST /auth/verify`, `GET /admin/professionals` and `POST /admin/professionals/{uid}/review`; the code has `/auth/me`, `/professionals/admin/pending` and `/professionals/admin/{uid}/review`.
3. **`is_therapist` is undocumented in the contract** (see A1), and the contract says roles are user, professional and admin only, while `tests/test_chat_integration.py` asserts a user with role `companion`. Say how a companion is represented and who sets `is_therapist` to true: the apply route always writes false, the review route never changes it, and nothing in the repo (including `init_db.py`) writes true. As it stands, no profile can ever be a therapist.
4. **Tests import a module that does not exist.** `tests/test_chat_integration.py` imports `routes.auth_routes`, which is not in the repo. The frontend's `chat.ts` calls `/auth/request-code` and `/auth/login`, which no route serves. `LoginForm` cannot work against this backend.
5. **The `/chat/*` routes have no authentication.** Anyone can list the test accounts and create or read a conversation by passing any `user_id` and `peer_id`. The contract says a Firebase token is required on every request. Test only, but it should say so.
6. **Re-applying is undefined** (A5).
7. **The `/auth/me` response is not documented.** It returns only `uid`, `role` and `account_status`. There is no display name or phone, so the greeting name can only come from the browser until `GET /users/me` exists.
8. **CORS.** `ALLOWED_ORIGINS` defaults to `:3000`, `127.0.0.1:3000` and `:5173`. The dev server (`:3123`) and the deployed site (`xotofrontendcheck.vercel.app`) would be blocked.
9. **Missing frontend integration notes.** Phone sign-in is a Firebase client flow, not a backend route, but the contract does not say which Firebase web configuration, test phone numbers or sign-in settings the frontend should use. That is the real blocker for sign-in, not a missing endpoint.
10. **Two chat billing models** (A12) and **admin-set versus professional-set pricing** are both listed under "decisions pending". The frontend cannot show a price until they are settled.
11. **A rejected or suspended professional** has no documented user-facing state or message.

## D. What is left, in order

1. Send the teammate section C (and ask for the `is_therapist` filter and a re-apply rule). A1, A5, A12 and A15 wait on that.
2. Wire the real professional list and companion chat, with the filter, error states (A13) and the paise conversion (A12).
3. Run the Impeccable `critique` and `audit` on the flows above (not done yet).
