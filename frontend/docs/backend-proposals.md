# Frontend proposals beyond the schema (for the backend team)

7 December 2026, sections A to F re-checked on 9 December. Checked against `backend/schema.json` (V7), `backend/API_CONTRACTS.md` and the routes on `dev` at `c936a39`.

The frontend changed nothing in `backend/`. The professional workspace (`/therapy/pro`) runs on made-up bookings kept in the browser, shaped like `service_sessions` (`frontend/src/services/pro.ts`). This page lists what the screens need that the schema or contract does not give yet. Everything here is a proposal: if you pick another shape, the frontend follows yours.

## A. Proposed additions to the schema

**Status, 9 Dec (dev at `2a5cf7d`):** A1 to A4 are not in the backend (`routes/sessions.py` has no `client_name_snapshot`, `block_minutes` or cancel reasons). A5 is half done: the directory reads `registration_number` and `languages`, but `POST /professionals/apply` drops them, so they are never stored (guide section 4). Still open.

| # | Proposal | Why the screen needs it | Used in the frontend as |
|---|---|---|---|
| A1 | `service_sessions.client_name_snapshot` (string), the mirror of `professional_name_snapshot` | A professional can't read the client's `users` record, and a request must say who is asking. The client's display name only, never phone or email | `Booking.client_name_snapshot` |
| A2 | Fixed keys inside `pricing_snapshot`: `model`, `mode`, `amount` (paise), `currency`, `block_minutes` | The schema says "agreed model, mode, amount and currency" without key names | `Booking.pricing_snapshot` |
| A3 | A block length (`block_minutes`) beside `audio_fixed_price` and `video_fixed_price` | We sell one fixed price for one block (₹900 for 50 minutes). No field holds the 50, and `pricing_model` defaults to `per_minute` | Request card, booking rows, call timer |
| A4 | Values for `end_reason`: `cancelled_by_client`, `cancelled_by_professional` | History says who cancelled | Status words "You cancelled", "Client cancelled" |
| A5 | Professional's registration body and number (RCI or NMC), and languages. `additional_data` would do if you don't want columns | Clients choose on both. `qualifications` holds neither cleanly | Profile page, "Set by Xoto" |

## B. Missing routes, in the order the screens need them

**Status, 9 Dec (dev at `2a5cf7d`):** done on `dev`: `GET /sessions`, `/accept`, `/reject`, `/cancel`, `/start`, `/end`, and `display_name` plus rates in the directory. Still missing: `/communication-token`, `POST /complaints`, `GET /users/me`, and any push for a new request. Block length is still not in the directory.

All are in `API_CONTRACTS.md` under "Proposed interfaces" unless marked new.

| Route | Screen |
|---|---|
| `GET /sessions` (professional sees their own, with the fields above) | Today, Sessions |
| `POST /sessions/{id}/accept`, `/reject`, `/cancel` | Request card, booking row |
| `POST /sessions/{id}/communication-token`, `/end` | Waiting room, call |
| `POST /complaints` | Report on each booking (today it is saved in the browser only, and says so) |
| `GET /users/me`, `POST /users/me` | Names. `/auth/me` returns no `display_name` |
| **New:** a way to tell the professional a request has arrived (Socket.IO event or a Firestore listener, your choice) | An instant request expires in 60 seconds, so polling is too slow |
| **New:** `display_name`, price per mode and block length in `GET /professionals` and `/professionals/me` | `public_profile` returns none of them, so real professionals can't be listed by name or price |

## C. Rules the frontend assumes (please confirm or correct)

**Status, 9 Dec (dev at `2a5cf7d`):** no reply recorded. All eight remain assumptions.

1. A session can start only when `secured_amount_paise` ≥ `pricing_snapshot.amount`. The UI shows this as "Waiting for payment" or "Paid".
2. The waiting room opens 15 minutes before `scheduled_at`. The contract sets no window.
3. A booking cancelled before it starts: the UI says refund rules aren't final.
4. A professional with a live session, or an accepted instant request, gets no second request.
5. **The server sets a professional `away` on sign-out and on lost connection.** The frontend tries on sign-out, but a closed tab or a dead phone sends nothing.
6. A booked session nobody starts is closed by the server once its block has passed. Until then the screens call it "Didn't start" and offer no waiting room.
7. An instant request that would run into a booked session: the frontend warns and lets the professional accept anyway. If the server should refuse it, say so and the button goes.
8. The member side still uses its own state names (`payment_pending`, `paid`, `live`, `ended`, `declined`). The frontend will map them to schema statuses when `/sessions` exists; no change needed from you.

## D. Open decisions that change screens

**Status, 9 Dec (dev at `2a5cf7d`):** all four still open.

- **Advance booking.** The schema has `scheduled_at`, but advance booking is not selected. "Coming up" shows booked times. If only instant requests ship, it holds accepted-and-waiting sessions only.
- **History.** `API_CONTRACTS.md` records an earlier client request for no customer-facing history after a session. The professional History and the member Sessions list both show history. Please confirm before real data.
- **Earnings and commission.** Undecided, so the UI shows what clients paid, never the professional's share.
- **Chat sessions.** `session_type` includes `chat`; the professional screens handle audio and video only.

## E. Companions

**Status, 9 Dec (dev at `2a5cf7d`):** a companion now has a way in: they apply through the single-account flow and `applicant_type` and `additional_data` carry the profile (guide section 4), but the server drops both today. The desk (requests, chats, block and report, earnings) is still all open.

The schema has no place for a companion profile. The screens collect display name, mood, two prompts with answers, topics, languages, a short description, and availability. `users.role` has no companion value. `is_therapist` exists, but nothing sets it to `true`, so a filter on it would return nobody.

The companion desk (`/companion`, `/companion/chats`) runs on made-up chats kept in the browser (`frontend/src/services/desk.ts`). To run on real data it needs the following, all new or still only proposed:

| Need | Why |
|---|---|
| A chat request: member display name, topic, requested time, with accept and decline; it lapses after 60 seconds | Request card |
| A push to the companion when a request arrives (Socket.IO event or listener) | 60 seconds is too short to poll |
| A list of the companion's conversations and chats for the last 30 days, with status and billed seconds | Chats page. Today `/chat/users` returns every test account, and `ChatRoom` opens a companion's chat with the first client in it, so a companion can't choose between members |
| End a chat from the companion's side | "End chat" |
| Block and report by a companion against a member | Both are saved in the browser only |
| What the member was billed per chat, and later the companion's share | Today's totals show billed amounts at a demo rate of ₹8/min and never an earnings figure |
| The server sets a companion `away` on sign-out and on lost connection | Same as rule C5 |

**A bug to fix in the shared chat screen.** In `ChatRoom.tsx`, whether the viewer is a companion is read only from the chat server's user list (`isCompanionSession`). While that list is loading, or if the server can't be reached, a companion is shown the member's "Add money to chat" screen. The frontend did not change it. Suggested fix: also treat `getUser()?.role === "companion"` as a companion session.

**Editing a companion's card (`/companion/profile`).** `ProfileUpdate` takes only `title`, `specialization` and `bio`, so the screen can save the about text and topics. Please also accept `display_name`, `languages` and `additional_data` (mood and prompts); until then those are shown read-only.

## F. Things that block a real sign-in today

**Status, 9 Dec (dev at `2a5cf7d`):** the CORS item is done (`localhost:3123` is in the default `ALLOWED_ORIGINS`; the deployed origin still needs adding). `/auth/request-code` and `/auth/login` still do not exist on `dev`.

- The sign-in screen calls `/auth/request-code` and `/auth/login` (through `services/chat.ts`). No route on `dev` serves them. The demo professional number works only in development builds, so **on a deployed build nobody can sign in as a professional**.
- The CORS default (`ALLOWED_ORIGINS`) lists ports 3000 and 5173. The frontend dev server runs on 3123, and the deployed origin needs adding too.

## G and H. Applying, rates and the admin panel

Moved on 9 December to [`backend-guide.md`](backend-guide.md), which is the one current page for the apply flow, rates, the admin panel, the strings the UI matches and how to test. Nothing is kept here, so the two cannot drift apart.
