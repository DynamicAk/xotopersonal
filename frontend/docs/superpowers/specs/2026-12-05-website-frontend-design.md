# Website frontend design: two front doors

> Superseded in part by `2026-12-05-one-flow-redesign-design.md`: `/` is now the landing page, there is one look, and `/people` lists everyone.

Date: 5 Dec 2026 · Owner: Member 1 (frontend) · Status: revision 2, cloner approach

> **Revision 2 (5 Dec 2026, decided by you):**
> - The first hand-built therapy page is dropped.
> - Therapy now takes Amaha's layout and flow, including its login and signed-in screens. Stay close to Amaha.
> - Companions now take Rentacyberfriend's layout.
> - The work runs through the AI website cloner template (Next.js 16). Every word, image and promise is ours, and every critique failure gets fixed.
> - Unchanged: voice and video only, prepaid block, companion world as a mock after the demo, placeholder quiz, priority order.
Research behind this doc: [Frontend research: companion & therapy website](https://claude.ai/artifact/7VinDjo2xwVAr943uoXugh)

## Intent

One platform, two products that must never feel like one:

- **Companion world**: paid, per-minute, text-first conversation with verified adult companions. Non-sexual, India, rupees, UPI. Source: the companion writeup (28 Nov 2026).
- **Therapy world**: sessions with professionals the team hires. Source: the 5-day counselling MVP plan (PDF).

Why Amaha and RACF as layout sources: their layouts are familiar to Indian users and already proven. Our critiques show exactly where they fail, so we keep the structure and fix the failures.

Why two front doors: therapy needs clinical credibility, and sitting next to paid companionship would cost it that. The companion side needs warmth without dating cues. Each world gets its own home, look, motion and words. They share one engine (accounts, wallet plumbing, components), plus one deliberate bridge: a crisis or "talk to a professional" handoff from companion to therapy.

Why "most impressive in the market" is reachable: both incumbents are weak. Rentacyberfriend scores 17/40 and Amaha 22/40 on Nielsen's heuristics. Their failures are listed in the research doc and become our checklist.

Website now; the mobile app comes later. Everything is designed phone-first at 390 px.

## Goals

1. Therapy demo for the 5-day plan: a client finds an available professional, requests, is accepted, pays (Razorpay test), talks by voice or video, and sees the billing summary. Per PDF days 1-5.
2. Companion world: explore, profile, request with countdown, live chat with visible meter, end with rating and tip, wallet top-up, companion-side availability, incoming request and earnings.
3. Beat the incumbents on every critique theme, as listed under Quality bar below.
4. Hand Members 2-4 a frontend whose mock data layer matches the shared contracts, so swapping in real services on Day 4 changes the data layer, not the screens.

## Non-goals

- Admin panel (Member 4 owns basic admin).
- Backend, payments verification, call infrastructure (Members 2-4).
- Native mobile app, Hindi/regional UI (writeup P2), voice calls in the companion world (writeup P2).
- Text chat sessions in the therapy world (decided: voice and video only).
- SEO and server rendering for public profiles.

## Anti-goals: a failure even if it works

- Anything that reads as dating: hearts as the main icon, "girlfriend" framing, suggestive imagery, gender as the first filter.
- Spending pressure: streaks, "she misses you" pushes, countdowns on top-up.
- Third-party ads anywhere.
- A price that changes between card, profile and button, or that appears only after starting.
- Safety, crisis help or Report hidden in an FAQ or footer.
- Therapy pages that show companion promotions.
- Main-button contrast below 4.5:1, marquees, motion that ignores reduced-motion.

## Constraints

- Frontend stack: Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn/ui, from the AI website cloner template. The PDF named React and Tailwind; Next.js is React.
- The repo's backend is FastAPI with PostgreSQL, JWT auth, WebSockets and S3, not the Firebase the PDF names (found 5 Dec 2026). Frontend hosting is still to be agreed with Member 2; the app builds as a standalone Node server or can switch to static export.
- Time: 5 days at 5-6 hours for the therapy demo. The companion world follows after.
- Test accounts, synthetic data and Razorpay test mode only. No real patient care.
- Calls use Agora Web SDK (Member 3); presence and chat come from the backend's WebSockets (Member 2).
- Performance: under 200 KB JS on first load (gzipped), LCP under 2.5 s on a mid-range Android over 4G.
- Accessibility: WCAG 2.2 AA, 44 px touch targets, visible focus, reduced-motion support.

## Approaches considered

| Approach | Gains | Costs | Verdict |
|---|---|---|---|
| **Cloner template: Next.js 16 + shadcn + Tailwind v4, layouts cloned from Amaha and RACF** | Proven layouts fast; captures spacing, type and states; server rendering for public pages | Risk of copying brand or failures; guarded by the never-ship and fix rules in AGENTS.md | **Chosen** (you decided, revision 2) |
| Vite + React + Tailwind, original design | Full creative control | First hand-built page didn't land; slower to a convincing demo | Dropped |
| Expo (React Native + web) | One codebase becomes the mobile app | Web feels less polished; Agora Web SDK and MediaRecorder in Member 3's plan are browser-only | Rejected for now |

## Decided

- Two front doors (you decided).
- Therapy world look: **Amaha's layout**, stuck to closely. Its fonts are Fraunces and Quicksand (both open). Our accent replaces Amaha's orange, which fails contrast at 3.2:1. Motion is slow and eased (300-500 ms). Supersedes "daylight calm".
- Companion world look: **RACF's layout**. Its fonts are Poppins and Inter (both open). Our palette replaces RACF's cyan, which fails at 2.4:1; evening warmth (dark, amber and coral) is the default unless you choose otherwise. Motion is quick and springy (150-250 ms).
- **Never ship** either source's name, logo, images, copy, stats or scripts. Brand: "Xoto" (working name, text wordmark).
- Therapy sessions: **voice and video only** (you decided).
- Therapy is built first.
- Mock data until Day 4, shaped to the shared contracts.

## Information architecture

Routes, mapped to their source pages (shortcut: path-based worlds on one domain for the demo; separate domains or subdomains are a launch decision):

```
/                      → redirects to /therapy during the demo (my call; see Decisions from review)
/therapy               Therapy home
/therapy/find          Professional list: "available now" first, filters in a bottom sheet
/therapy/match         "Find your fit": 5 questions, feelings first, "I'm not sure" path
/therapy/p/:id         Professional profile
/therapy/request/:id   Request sheet → waiting for acceptance → payment → waiting room
/therapy/session/:id   Voice or video call screen
/therapy/session/:id/summary   Duration, amount, receipt, rebook
/therapy/login         Phone and OTP (Amaha layout), only after the booking summary
/therapy/home          Signed-in home: upcoming session, request again, crisis help
/therapy/sessions      My sessions (upcoming, past, rebook)
/therapy/me            Account, privacy, crisis help
/therapy/pro           Professional dashboard: online toggle, incoming requests, today, earnings
/friends               Companion home (Explore)
/friends/c/:id         Companion profile
/friends/chat/:id      Request countdown → live chat with meter → end, rating, tip
/friends/chats         Chat history
/friends/wallet        Balance, top-up sheet, history
/friends/me            Profile, safety, settings
/friends/hub           Companion side: online toggle, incoming request, earnings, schedule
/friends/login, /friends/signup, /friends/become, /friends/faq   RACF-derived account and info pages
```

Navigation: bottom tab bar on phones, top bar from 1024 px.

- Therapy tabs: Home · Find · Sessions · Me
- Companion tabs: Explore · Chats · Wallet · Me

The only links between worlds:

- a quiet footer link each way;
- the crisis or "talk to a professional" handoff inside companion chat (writeup self-harm flow).

## Key flows

**Therapy demo (PDF Day 4 journey):**

1. Find: the list shows "available now" professionals first.
2. Card: photo, name, qualification plus an RCI/NMC badge, languages, price per session, and the primary button "Request voice or video".
3. Request sheet: mode, price, the cancellation line, and a privacy line. No phone number is asked for before this summary.
4. Waiting: a live countdown, with Cancel always available.
5. On accept: Razorpay test checkout, UPI first.
6. On verified payment: a waiting room with a device check (mic and camera permission, with a denied-permission recovery screen), then the call.
7. End: summary with duration and amount, then rebook.

**Companion chat:**

1. Profile: "Start chat · ₹8/min · first minute free".
2. Wallet check: if the balance covers fewer than 5 minutes, a top-up sheet opens inline.
3. Request: 60-second accept countdown in one status bar.
4. Live chat: pinned meter showing minutes, ₹ spent and balance left. Warning at 2 minutes left; pause at zero.
5. End: rating, optional tip, Report.

Safety bar in chat: End · Report · Block always visible. The crisis screen appears when the backend flags self-harm, and those minutes are not charged.

## Quality bar: the critique checklist

Every item maps to an incumbent failure from the research doc.

- At least 4.5:1 contrast on all text and buttons, in each world's theme.
- At least 44 px targets, visible `:focus-visible` ring, real buttons and links (no click-handled divs or headings), one link per card.
- At least five people per phone screen in lists. The first card sits above the fold.
- Price in ₹ identical on card, profile and button. "First minute free" next to the price.
- Conduct line and Report on the profile and the start button. Crisis entry ("Need help now?", Tele-MANAS 14416) in the therapy header and the companion Me tab.
- Registration number on therapy profiles. The companion verified badge is free and separate from anything paid.
- Stable list order with a stated sort and a result count. A real empty state with "Clear filters".
- No marquees or auto-rotating carousels. `prefers-reduced-motion` honoured.
- Every async screen has loading, error, offline and busy states (PDF Day 4). Denied mic/camera has its own recovery screen (PDF Day 5).

## Data layer

`src/services/` holds one module per teammate contract: auth, professionals/companions, presence, sessions, payments, wallet. The mock versions return the same shapes with simulated latency and failures.

Day 4 swaps each module's internals for the FastAPI backend (REST and WebSocket), Agora or Razorpay calls. No screen calls the backend directly.

## Design system

Fonts, type scale, spacing and radii come from the cloned sources. Accent colours are ours, chosen in `/impeccable init`, which writes DESIGN.md from the existing `PRODUCT.md`, and checked against the 4.5:1 floor. Each world scopes its tokens and fonts in its own `layout.tsx`. The design skills and the moment each one runs are listed in `frontend/CLAUDE.md`.

## Development loop: Impeccable stays in it

Every plan, CLAUDE.md and task doc written for this build carries these commands. A UI task is not done until its Impeccable step has passed.

| When | Command | What it does |
|---|---|---|
| Once, before any UI code | `/impeccable init` | Writes DESIGN.md from PRODUCT.md (both worlds' tokens) |
| Step 0, per route | Inspect the source page, then the de-brand greps and `npm run check` | Layout evidence and first build, with our content |
| Once, at project setup | `/impeccable hooks on` | Runs the design detector automatically after every UI file edit |
| After each screen is built | `impeccable detect --json <changed files>` (if hooks are off) | Rule-level check: contrast, tap targets, banned patterns |
| End of each day's screens | `/impeccable critique <route>` at 390x844 | Full heuristic review; target 32/40 or better |
| Before each day's PR | `/impeccable audit <route>` | Accessibility, performance and responsive checks |
| After motion work | `/impeccable animate <route>`, then a motion review | Purposeful motion that honours reduced-motion |
| Day 5, before the final PR | `/impeccable polish` | Final pass on remaining critique findings |
| When a token or component changes | `/impeccable document` | Keeps DESIGN.md in step with the code |

Launcher on this Windows machine: `& "C:/Users/omkar/.claude/plugins/cache/impeccable/impeccable/4.13.1/skills/impeccable/scripts/impeccable.cmd" <verb>`.

## Left to the builder

- Accent values, iconography, illustration style (via Impeccable, within the cloned layouts).
- Component library choices within the 200 KB budget (for example a headless sheet/dialog primitive).
- Mock data content (synthetic names and photos only; generated, no real people).

## Decisions from review

**Decided by you (5 Dec 2026):**

- **Therapy billing is a prepaid block.**
  - The client pays upfront for a fixed block (default 50 min, set per professional).
  - The call screen shows a timer, warns at 5 minutes left, and ends at the limit.
  - The summary shows the time used.
  - Ending early raises no refund prompt in the UI; refunds are a backend rule (Member 4).
- **The companion world is a mock prototype, built after the demo.**
  - It is fully clickable on fake data: meter, wallet, 60-second expiry and the crisis screen are all simulated on the client.
  - It is excluded from the demo build.
  - Its real backend is a later phase with its own owner.
- **The match quiz uses placeholder questions.**
  - The UI is built with five clearly marked placeholder questions in a single content file (`src/content/match-questions.ts`), for a professional to replace.
  - Answers map to professional tags such as languages, focus areas and gender preference through that same file.

**Decided by me (marked so you can check them):**

- **Contracts.**
  - On Day 1 morning I write `src/services/types.ts`: the session states (`requested → accepted → payment_pending → paid → live → ended | declined | expired | cancelled | failed`), the professional and presence shapes, the payment start (create order → Razorpay handler → verified status) and the call token fetch.
  - I send it to Member 2 to confirm or correct the same day. Their version wins; mocks follow it.
  - Member 3 owns the Agora join/leave logic. I own the call screen UI and its controls, which call Member 3's functions.
- **Demo build.**
  - A build flag (`NEXT_PUBLIC_WORLDS=therapy`) leaves `/friends` and the cross-world link out of the deployed demo.
  - `/` goes to `/therapy`.
- **Professional accounts.** Same phone OTP login. For the demo, test professionals are pre-seeded with a `pro` role, so there is no pro self-registration. `/therapy/pro` is a role-checked route.
- **Themes.** One theme per world: companion dark, therapy light. That makes two themes, each checked for contrast. Light companion and dark therapy are later.
- **Bundle.** The Agora SDK and call screen load on demand, which keeps the first load under 200 KB.

**Priority order for the 5 days (cut from the bottom):**

1. Find
2. Profile
3. Request and accept
4. Payment
5. Call
6. Summary
7. Pro dashboard (online toggle, incoming request)
8. Loading, error and permission states
9. My sessions
10. Match quiz with placeholders

The companion world is built after the demo.
