# Backend guide: what the frontend calls and needs

Updated 9 December 2026. Written against `backend/routes/*.py` and `backend/API_CONTRACTS.md` (v2.0) on `dev` at `2a5cf7d`. Where this page and the backend disagree, the backend wins and this page is wrong: tell the frontend and it is fixed here.

It covers the single-account flow (sign up once, apply as a professional or a companion, an admin approves) and the admin panel. The professional workspace's sessions are in `backend-proposals.md` (sections A to E).

All calls go through `frontend/src/services/backend.ts`, so renaming a route on your side is a one-line change there.

## 1. Routes at a glance

| Route | Used by | Status |
|---|---|---|
| `POST /users/me` | Sign-in (provisions an ordinary user) | Exists |
| `GET /auth/me` | Which home an account belongs to | Exists |
| `GET /auth/admin-check` | Admin gate | Exists |
| `POST /professionals/apply` | Apply forms | Exists. **Drops five fields** (section 4) |
| `GET /professionals/me` | Application status, profile page | Exists. 404 means "not applied" |
| `PATCH /professionals/me` | Profile edit, availability, **rates** | Exists. **Drops the rate fields** |
| `GET /professionals?therapists_only=true`, `GET /professionals/directory/{uid}` | Member directory | Exists |
| `GET /professionals/admin/pending` | Admin panel (fallback list) | Exists |
| `PATCH /professionals/admin/{uid}/review` | Admin review | Exists |
| `POST /professionals/admin/{uid}/sync-role` | Admin, after a half-saved approval | Exists |
| `GET /professionals/admin/applications` | Admin dashboard and list | **Needed** |
| `GET /users` | Admin users screen | **Needed** |
| `PATCH /professionals/admin/{uid}/applicant-type` | Admin type change | **Needed** |

Until the three needed routes exist, the admin screens say "the server can't do that yet" (a 404 with `detail: "Not Found"`, or a 405, means "not built"). Only pending applications can be listed and reviewed.

## 2. Routes that are needed

**`GET /professionals/admin/applications?status=&limit=100`** (admin only). `status` is optional: `pending`, `approved` or `rejected`. Response:

```json
{ "items": [ { "...a professional_profiles document..." } ],
  "counts": { "total": 12, "pending": 3, "approved": 7, "rejected": 2 } }
```

`counts` is optional but wanted: without it the Dashboard tallies the returned items and shows "N+" at 100. There is no cursor, so please return the oldest items first, or tell us the order. Each item should carry what `GET /professionals/me` holds, plus `email` (so an admin can tell who applied) and `display_name`.

**`GET /users?limit=100`** (admin only):

```json
{ "items": [ { "uid": "...", "email": "...", "display_name": "...", "role": "user", "account_status": "active" } ] }
```

`user_id` is accepted instead of `uid`, as the users collection stores it. `email` and `display_name` are optional. The screen shows the server's `role` as it is, so an approved companion appears as `professional`.

**`PATCH /professionals/admin/{uid}/applicant-type`** (admin only). Body `{ "applicant_type": "therapist" | "companion", "consent": true }`, response `{ "professional_id", "applicant_type" }`. The admin ticks "The applicant has agreed to this change" and confirms before the request goes out, and the screen offers it only on a pending application whose `applicant_type` the server returns. Please enforce consent yourself too (reject `consent` other than `true`), and say what `is_therapist` becomes for an approved application.

**Rates in `PATCH /professionals/me`.** Approved professionals send:

```json
{ "pricing_model": "per_minute", "audio_call_enabled": true, "video_call_enabled": true,
  "audio_price_per_minute": 90000, "video_price_per_minute": 120000 }
```

For `fixed_price`, `audio_fixed_price` and `video_fixed_price` replace the per-minute fields. A mode that is off sends `null` for its price. All prices are integer paise. We apply our own bounds of ₹1 to ₹50,000 (`services/pricing.ts`); the schema names none, so please tell us yours.

## 3. Strings and statuses the frontend reacts to

Please keep these wordings, or give each a code and tell us.

| Answer | What the UI does |
|---|---|
| 403 `Role claim mismatch` | Refreshes the ID token once and repeats the request, then says "Your account changed. Sign in again." |
| 403 `Verified email required`, `Sign in with Google or email and password`, `Active user profile required` | A plain sentence for each (`explain()` in `backend.ts`). Any other 403 says "This account can't do that." |
| 401 or 403 on an admin route | The "This is for Xoto admins" screen |
| 404 on `GET /professionals/me` | "No application": shows the chooser |
| 409 `Application already exists` on apply | First application: goes to the status page. **Reapplying: "Applying again isn’t open yet. Your answers are kept, so try again later.", never success** |
| 422 on apply | "Some details are not valid" |
| 409 `Application already reviewed` or 404 on review | The item leaves the list: "already reviewed by someone else" |
| 409 anything else on review (for example `Applicant account is not eligible`) | The server's own `detail` is shown and the form stays |
| 400 on review | "This application can't be reviewed by you. If it is your own, another admin has to review it." |
| 503 starting `Review saved` | **Partial success.** The item leaves the list and a "Sync access" button calls `sync-role`. A retry of the review would only get a 409 |
| any other 503 | "Xoto is unavailable right now." The form keeps the reason and the admin may try again |

## 4. Fields the server drops today

`Application` in `routes/professionals.py` has six fields. The frontend also sends these, and Pydantic ignores them silently. The UI never shows them as saved; it shows only what `GET /professionals/me` returns.

| Field | Sent | Unlocks |
|---|---|---|
| `applicant_type` (`therapist` or `companion`) | Apply | Approval can set `is_therapist`. Until then **an approved professional lands on the companion home**. Also the admin's type change |
| `display_name` | Apply | The applicant's name in the admin panel and the directory |
| `languages` (`[]` if none) | Apply | Directory filter, admin detail |
| `registration_number` (therapist: `"RCI A12345"`, required; companion: `null`) | Apply | Admin verification, directory |
| `additional_data` (`{ "mood": "unwind" \| "fun" \| "talk" \| "learn" \| null, "prompts": [{ "question", "answer" }] }`, at most two prompts; a therapist sends `{ "mood": null, "prompts": [] }`) | Apply | A companion's card and the admin's companion details |
| Rate fields (section 2) | `PATCH /professionals/me` | Real rates for approved professionals. The UI reads the profile back and says "Saved" only if the values return |

The server also sets `is_therapist: false` and `additional_data: {}` itself on apply, whatever the body says. `verification_document_paths` is sent as `[]` while uploads are on hold. `specialization` holds the member-side concern ids (`sleep`, `worry`, `low`, `work`, `relationships`, `grief`) for the six common areas, so members who filter by concern find the professional. Anything else is plain text.

## 5. Rules the frontend assumes

- **Which home** (`doorFor`): role `admin` goes to `/admin`. An approved and verified professional with `is_therapist` goes to the therapist workspace, without it to the companion home. Applicants waiting or turned down stay members, and their status lives under Account.
- **One application per account** (one `professional_profiles/{uid}` document).
- **Reviews:** the reason (1 to 1000 characters) is required for approve as well as reject, and the applicant can read it through `GET /professionals/me`. The form says to write it as if they will. The UI hides `review_reason` from applicants (`SHOW_REVIEW_REASON` in `content/apply.ts`) until you say it may be shown.
- **Prices** are integer paise, never floats. The UI converts whole rupees.
- **Approving** also sets the Firebase role claim. The admin screen only reports what the review route answers.
- **A rejected applicant stays role `user`**, so the existing `professional_profiles/{uid}` document is what makes `POST /professionals/apply` answer 409. Reapply needs your decision (open question 1).

## 6. Differences from `backend/API_CONTRACTS.md` to settle

1. **Admin route names.** The contract's "Proposed interfaces (historical)" names `GET /admin/professionals`, `POST /admin/professionals/{uid}/review` and `PATCH /admin/users/{uid}/status`. The implemented routes are under `/professionals/admin/...`, and the frontend follows what is implemented. The three needed routes use the same prefix. If you prefer `/admin/...`, say so: it is one line each in `services/backend.ts`.
2. **`GET /users/me` or `POST /users/me`.** The contract proposes a GET; the implementation is a POST. The frontend uses `POST /users/me` to provision and `GET /auth/me` to read.
3. **Review evidence.** The contract says review needs evidence. The implemented route needs only a reason, and so does the screen.
4. **Account status changes.** The contract proposes `PATCH /admin/users/{uid}/status`. The Users screen is read-only, so it is not used.
5. **Price snapshot key.** The workspace's demo bookings use `pricing_snapshot.amount`; the backend snapshots `amount_paise`. This is not part of the apply or admin flow. The frontend will follow `amount_paise` when `/sessions` is wired.

## 7. How to test

**An admin test account.** `POST /users/me` refuses to create privileged accounts (403 `Privileged account requires administrator provisioning`), so provision one directly, as `fixture("admin", "admin")` does in `backend/tests/day3_integration.py`:

1. A Firebase Auth user with a password and a verified email.
2. The custom claim `{ "role": "admin" }`.
3. A `users/{uid}` document with `user_id`, `role: "admin"`, `account_status: "active"` and a `display_name`.

Both the claim and the document must say `admin`, or every call answers `Role claim mismatch`.

**Frontend setup.** In `frontend/.env.local` set the Firebase web config, `NEXT_PUBLIC_API_URL=http://localhost:8000` and, for emulators, `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL`. Run `npm run dev` (port 3123 is already in `ALLOWED_ORIGINS`). Sign in at `/start?mode=signin`. The page first asks which of three roles you are; for an admin the choice is ignored, and you land on `/admin`.

**A walk-through.**
1. Sign up a normal account, then apply at `/account/apply` as a professional and again (another account) as a companion.
2. Sign in as the admin. The pending list shows both. Today each shows only its title and account ID, because of section 4.
3. Approve one and reject the other, each with a reason. The Account page of each applicant shows the result.
4. Approve with the role claim failing to update: the page offers "Sync access".
5. As the approved professional, set rates under `/therapy/pro/profile`. If the server ignores them, the card says it did not keep them.

**Without a backend.** Start with `NEXT_PUBLIC_XOTO_DEMO_AUTH=1` and open `/admin`: it shows the screens with sample data that is kept in memory and goes nowhere, under a "Preview" banner. This is for looking at the screens only.

## 8. Open questions

1. Reapply: does it use `POST /professionals/apply`, or a new route? Does the 409 go away for a rejected applicant?
2. May applicants see `review_reason`?
3. Does "change type with consent" need a consent screen for the applicant themselves? None is built.
4. The three needed routes: the names and shapes in section 2, or others?
5. Pricing bounds, and whether a listing needs both modes' prices.
6. Documents: client SDK upload to `verifications/{uid}/*` (`storage.rules` denies all today), or a backend route?
7. `/auth/me` returns only `uid`, `role` and `account_status`. Adding `display_name` and `email` would remove the "Your account" placeholder on Account.
8. `is_therapist` after approval: set from `applicant_type` on approve, and re-set on a type change?

## 9. From the 11 December test round (chat and calls)

| Need | What happens today | What would close it |
|---|---|---|
| Call requests to someone who is away | The call buttons are now always enabled, as asked. `POST /sessions` still answers 409 `Professional is not available` when the professional is not online (`backend/routes/sessions.py:84`, and `:99-100` for `availability_status`), and the member sees that sentence. Not a frontend limit: the buttons are disabled only while the member is offline or a request is in flight | Accept the request and deliver it to the professional (with the payment step). Drop or relax the presence check at `:84`. Keep the `availability_status` check at `:99-100` if a professional who set themselves unavailable should still refuse requests |
| Accepting while offline | `accept_session` answers the same 409 `Professional is not available` when the professional's own presence is not online (`sessions.py:281-282`). If requests can reach offline professionals, they could not accept them | Let the check at `:281-282` pass once the professional is back, or word it differently from the member-side one, so the frontend can tell them apart. The frontend shows both with the same sentence today |
| Asking again for the same call | A second request to the same professional and type inside two minutes is refused with 409 `A request for this professional and session type was already sent…` (`sessions.py:108`). It can look like a request "not arriving" | Fine as a rule. Please return the remaining seconds (or `retry_at`) in the body so the screen can say when to try again |
| A second chat request to the same person | A conversation exists once per member and professional pair. If it is already `requested` or `accepted`, `POST /chat/requests` returns it and sends nothing (`backend/routes/chat.py:224-225`; the `chat_request` event is sent only for a new request, `:256`). So a member who ends the chat on their side and asks again produces no new request for the professional. The End chat button is only local, there is no close route | A route to end a conversation, or to reopen it as a fresh `requested` one, that emits `chat_request` again. Tell us the route and we will wire End chat to it. Until then the professional sees nothing new |
| "Some details are not valid. Check them and try again." on a voice request | That text comes only from a 422 (`frontend/src/services/backend.ts`, `explain`). Our two session-creating calls send `professional_id`, `session_type` and the fields the schema lists, so we could not find the cause from the frontend | The message now names the field, for example `(professional_id)`; whoever saw it can repeat it and tell us which. If it names a field we send correctly, the schema is stricter than `API_CONTRACTS.md`: send the request URL and response body from the browser's network tab |
| Profile photos | `GET /chat/professionals` sends no photo and `photo_path` is always `null`, so people show as initials | An optional photo URL in the list and in the profile routes. Tell us the field name |
| "Active" in a chat | Nothing says who is on the chat screen. "Chat active" only means the request was accepted | A server event to the conversation room when someone joins, leaves the screen (a new `leave_conversation` from us) or disconnects, for example `presence` with `{ "conversation_id", "user_id", "present" }`. The database presence rules let only professionals write their own, so the frontend cannot do this alone |
| Live notice of a video request | `POST /sessions` sends `voice_call_request` only when `session_type` is `audio`, so a video request waits for the next poll (up to 30 seconds of its 120) | Send the event for `video` too |
| Calls nobody is in any more | Closing the tab mid-call leaves the session `active`; `expired()` never ends a real active call and the professional stays reserved, so they can’t take new ones | End the call on the server once neither side is connected (the page must not, or a refresh would end it) |
| Declined chat requests | `GET /chat/conversations` leaves them out, so a declined request just disappears from the member's list | Optional: include them with `request_status: "declined"` |
