# Sign-in as, and profile onboarding

Status: built 7 Dec 2026 on the user's request ("build this"). Calls marked *call* are mine; the rest the user decided.

## What the user decided
- Sign-in and get-started both open with **who you are**: someone who wants to talk, or a Companion.
- Under Companion, a tickbox **I'm a professional hired by Xoto**. Professionals are in our database already, so their login is different: no sign-up, no onboarding.
- Onboarding builds a profile for **both** members and companions.

## Calls
- *The tick never grants a role.* It picks the door. After the code is checked, the account decides: `role === "pro"` goes to `/therapy/pro`. A ticked number that is not a professional is signed out and told Xoto adds professionals itself. Today the mock roster is `PRO_PHONE`; later it is the server role claim (the API contract says client-supplied roles are not authoritative).
- *No teammate file touched.* The picker and the sign-in logic live in `Flow.tsx`, around `LoginForm`, which keeps its props. `user.ts` is unchanged. Everything we store sits under `onboarding` and `application`, both cleared by `signOut`.
- *Companions are held for review.* A submitted companion is not added to `COMPANIONS`; the done screen says "in review" and lists the next steps from the product doc (ID, selfie check, bank, intro video, course and quiz, ACC-4). Those steps are listed, not built.
- *Mock submit is shaped like `POST /professionals/apply`* (title, specialization, bio, qualifications, extras in `additional_data`). The backend has no companion route yet: ask Member 2.
- *Companion card uses the one companion scheme* (yellow, ink, white), not mood colours.
- *Returning members skip onboarding* on sign-in (the mock has no server profile to check). Returning companions go to their status screen, or to the questions if they never finished.

## Questions
Companion: display name, kind of chat (the four moods), a line about you (20-200 characters), two prompts with answers, topics and languages, preview with Edit links and a required "I'm not a therapist" tick.
Member: display name, then the existing what's-on-your-mind, language and how-to-talk steps, then optional topics. Therapy concerns stay private; they are never shown to companions.

## Not built
Photo upload, the verification steps, the companion home screen, hiding the companion choice in a therapy-only build (the `NEXT_PUBLIC_WORLDS` flag is not read anywhere in the code), and any backend call.

## Changes after the design critique (7 Dec)
Critique: 25/40, 26 findings (`.impeccable/critique/`). The user kept the tick under Companion and the role choice at sign-in, and asked for P1 plus the cheap P2 fixes.
- *A refused professional tick no longer signs anyone out.* The session, draft and in-review application stay. The screen offers "Continue as a companion" and "Use a different number". There is still no team contact to link to; add one when it exists.
- *New member question first:* "A companion to chat with" or "A registered professional". Companion members skip the therapy steps and end at `/friends`. Their topics are saved to the profile only; nothing uses them for matching yet.
- *Rate step (dropped 7 Dec, see below):* slider plus buttons, the ₹5-50 range and a reason at each limit. The copy no longer implies the companion pays. Xoto's share is not final (API contract, open commercial points), so no earnings figure is shown. **Open question for the team: is the free first minute paid to the companion?**
- *Preview:* the not-a-therapist tick sits above the card, long names and words wrap, the about step shows its minimum, and Enter advances from the name step.
- *Not done:* the other P2/P3 findings (topic caps and split, per-door asides, prompts wording, withdraw application, page titles, form Enter on every step).

## Aligned to the backend docs (7 Dec)

Source of truth, in order: the route code in `backend/routes/auth.py` and `professionals.py`, then `backend/API_CONTRACTS.md` v2.0, then `schema.json` V7. Only routes that exist in code are called (`src/services/backend.ts`); everything else in the contract is a proposal.

**Decisions.** The rate step is gone: prices are not client-authoritative and the pricing policy is pending, so no price is asked or sent, and the card shows none. Sign-in is a token seam only: `getIdToken()` returns null until Firebase Auth is wired, and then the demo path runs and says so. No `firebase` package was added.

**Field mapping** (what POST `/professionals/apply` receives, and what stays in the browser):

| Answer | Backend field | Note |
|---|---|---|
| Kind of chat | `title` | "<Mood> companion", at most 120 characters |
| Topics | `specialization` | 1-20 items |
| About | `bio` | at most 3000 (the form caps it at 200) |
| none | `qualifications` | sent as `[]`: companions are not licensed |
| none | `verification_document_paths` | sent as `[]`: Storage rules are deny-all today |
| Display name | no home | needs a profile-update route (`POST /users/me`) |
| Two prompts, languages | no home | the `Application` model drops unknown keys without an error, so they are not sent |
| "I'm not a therapist" tick | no field | `is_therapist` is set by Xoto, not the client |

Kept in this browser under `application`: display name, mood, prompts, languages and whether the application really reached the server (`sentToBackend`).

**Who gets which door.** An approved companion also has role `professional`, so the role never opens the therapist dashboard alone. `doorFor` needs `is_therapist`, approval and verification. The "professional hired by Xoto" tick never grants anything: the account decides.

**Gaps for the backend owner** (corrected 7 Dec: an earlier version of this list wrongly called phone sign-in a missing backend route)

1. Phone sign-in is a Firebase client flow, so the backend needs no OTP route. What is missing is `POST /users/me` (proposed, not implemented): without a `users` document every call answers 403 "Active user profile required", so a new account cannot apply. The frontend still needs the Firebase web configuration and test phone numbers to wire sign-in.
2. CORS allows `:3000`, `:5173` and `127.0.0.1:3000`; the dev server runs on `:3123` and the deployed site on Vercel.
3. `LoginForm` calls `/auth/request-code` and `/auth/login`, which no route serves; `tests/test_chat_integration.py` imports a `routes.auth_routes` module that is not in the repo.
4. The apply model has nowhere to keep a display name, prompts, languages or a mood. Say if they should be added.
5. Storage and Firestore rules are deny-all, so document upload cannot work yet.
6. `/auth/me` and the professional routes are untested in the backend, and `API_CONTRACTS.md` still says only `/health` and `/auth/health` exist.
7. Pricing policy, and whether the free first minute is paid to the companion, are still open.
8. `is_therapist` is not in `API_CONTRACTS.md`, `GET /professionals` cannot filter by it, and nothing in the repo ever sets it true.

The full list, with the audit it came from, is in `docs/research/2026-12-07-ux-continuity-audit.md`.

**Verified.** Unit tests with a stubbed `fetch` cover method, path, bearer header, exact body keys and every error status. A browser pass against a throwaway local stand-in shaped from the route code showed: a plain-user account refused at the professional door, an approved therapist let in on a number that is not the demo one, a companion application sent with exactly the five fields, 403 shown as a message, and 409 carrying on to the status screen. Not tested against the real backend: there are no Firebase credentials.
