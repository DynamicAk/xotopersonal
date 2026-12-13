# Professional workspace

7 December 2026. Built without a separate approval round: the request was to build it and fill the gaps. Every call below is open to change.

## Intent

A professional hired by the team opens Xoto between sessions, mostly on a phone. They need to answer a waiting request, see what is coming, join on time, and look back at what happened.

## Approaches

1. **Four screens with their own tabs: Today, Sessions, Profile, Account.** Chosen. Each question has one place, and it matches the member side's tab pattern.
2. One long dashboard page. Less code, but history buries the request and the next session.
3. A calendar-first view. Practice tools do this, but advance booking and a schedule editor are not decided.

## Screens

- **Request bar**: an instant request with its 60-second clock sits above the tabs on every screen a professional can open. It lives in the app shell, so moving between tabs does not reset it. It warns when the session would run into a booking, and leaves a note when answered or missed.
- **Today** (`/therapy/pro`): online switch, coming up by day, the last seven days, how requests work.
- **Sessions** (`/therapy/pro/sessions`, `?view=history`): upcoming and history, filters, totals, details per booking, cancel, report.
- **Profile** (`/therapy/pro/profile`): title, topics and bio are editable (the fields `PATCH /professionals/me` accepts). Qualifications, price and registration are read-only.
- **Account** (`/therapy/pro/account`): the shared Account page.
- **Call** (`/therapy/pro/session/{id}`): the member call screen, told which side it is on.

## Role separation

Members, companions and professionals each get their own navigation. A page that belongs to another role says so and links home. This is a front-end guide only: **the server must enforce roles**.

## Data

`services/pro.ts` holds demo bookings shaped like `service_sessions`, in `localStorage`, seeded again each day. Availability and profile edits use the real routes when a signed-in token exists. What the schema lacks is in `docs/backend-proposals.md`.

## Out

No calendar or schedule editor, no earnings, no rate editing, no client notes, no sound or vibration for a request, no microphone level meter, no keyboard shortcuts.
