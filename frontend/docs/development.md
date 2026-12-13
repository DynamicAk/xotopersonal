# How we build Xoto's frontend

The working guide for every session, human or agent. It covers what to read, the loop each piece of work follows, and when each skill and the advisor come in. `AGENTS.md` holds the rules; this file holds the process.

## 1. Before you start

Read these, in this order:

1. `AGENTS.md`: the product, the hard rules and the stack.
2. `PRODUCT.md` and `DESIGN.md`: who it is for, plus the tokens, type and components.
3. The spec for the area you're touching, in `docs/superpowers/specs/`:
   - companions: `2026-12-06-companion-swipe-design.md`;
   - landing and the one-flow look: `2026-12-05-one-flow-redesign-design.md`;
   - onboarding: `2026-12-05-onboarding-design.md`;
   - therapy and the overall scope: `2026-12-05-website-frontend-design.md`.
4. The research in `docs/research/`: competitor critiques, swipe and colour references.

Run `npm ci` and `npm run check` to establish the baseline. For Firebase setup and local sign-in, see [Authentication integration](../AUTH_INTEGRATION.md).

## 2. The loop: every feature, every screen

```
 1 Brainstorm ─► 2 Research ─► 3 Advisor ─► 4 Spec ─► 5 Plan
                                                       │
 10 Commit ◄─ 9 Advisor ◄─ 8 Verify ◄─ 7 Review ◄─ 6 Build (tests first for logic)
```

| # | Step | What happens | Tools |
|---|---|---|---|
| 1 | Brainstorm | Find out what the user wants and why. One question at a time. Skip the questions when the user says "start cooking", but say your calls out loud. | `superpowers:brainstorming`; `mattpocock-skills:grilling` to stress-test a plan |
| 2 | Research | Look at real references before drawing anything: apps, design archives (Mobbin, Dribbble, Awwwards, Godly, Land-book, Page Flows, Refero) and primary sources. Write the findings to `docs/research/`. | `mattpocock-skills:research` (background agent), `anthropic-skills:deep-research` for big questions, web search |
| 3 | **Advisor** | Before writing anything substantive. It catches conflicts with earlier decisions (for example "no dating cues" against a swipe deck). | `advisor` |
| 4 | Spec | A short design doc in `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`: intent, calls made, screens, what's out. | `superpowers:brainstorming` |
| 5 | Plan | Tasks small enough to verify one at a time. | `superpowers:writing-plans`, `mattpocock-skills` to-tickets |
| 6 | Build | Logic (billing, state, services) goes test-first. UI follows the design and motion skills below. | `superpowers:test-driven-development` or `mattpocock-skills:tdd`; design skills (section 3) |
| 7 | Review | Design review, motion review and code review. | Section 3 table, `ponytail:ponytail-review`, `/code-review` |
| 8 | Verify | `npm run check`. Then the real page in a browser at **390x844 and 1440x900**, with real pointer input (drag, hover, keys) and with reduced motion emulated. | `superpowers:verification-before-completion`, built-in browser or the Playwright plugin |
| 9 | **Advisor** | Before saying "done": make the work durable first (files saved), then call it. | `advisor` |
| 10 | Commit | In the user's identity only. No Claude co-author lines. Layered commits when asked. Never push without being asked. | git |

**The advisor is called at least twice per piece of work:** before the approach hardens (step 3) and before declaring done (step 9). Also call it when stuck, or before changing approach.

## 3. Design skills: when each one runs

Order of authority when they disagree:

1. the user's decisions;
2. `AGENTS.md` hard rules;
3. Impeccable verdicts;
4. everything else.

Note any conflict in the spec.

| Moment | Skill | What it gives us |
|---|---|---|
| A new screen or page | `frontend-design:frontend-design` | A distinctive direction, not a template |
| Landing and marketing pages | `frontend:design-taste-frontend` (tasteskill) | One section per screen, a hero entrance, one dealt moment, plain copy, no violet. Run its copy rules and checker. |
| Tokens, product and design docs | `/impeccable init`, `/impeccable document` | `PRODUCT.md`, `DESIGN.md` kept true to the code |
| After every UI edit | Impeccable hook (`/impeccable hooks on`) | Detector: contrast, tap size, banned patterns |
| End of each day's screens | `/impeccable critique <route>` at 390x844 | Heuristic score; target 32/40 or better |
| Before each PR | `/impeccable audit <route>` and the `impeccable:impeccable-finish-reviewer` agent | Accessibility, performance, responsive; build against spec |
| Drag, swipe, sheets | `emil:gestures` | 1:1 tracking, velocity-seeded springs, distance-or-speed commit, interruptible |
| Any new motion | `emil:animate`, `emil:choreograph` | Purpose, curve, duration, stagger, exits |
| Spring-feel and depth | `emil:apple-design` | Springs, materials, type tracking |
| Polishing a component | `emil:emil-design-eng` | Press states, origins, the small details |
| Where motion could help | `emil:find-animation-opportunities` | Proposals only |
| After motion work | `/impeccable animate <route>`, `emil:improve-animations`, the `impeccable:impeccable-motion-reviewer` agent | Motion review |
| Too much motion or jank | `emil:remove-animations`, `emil:animation-performance` | Cut and de-jank |
| Phone feel | `emil:mobile-native` | Safe areas, `dvh`, tap highlight, input zoom |
| Layout jumps | `emil:fix-layout-shift` | CLS on slow loads |
| Worst-case data | `emil:break-ui` | Long names, empty decks, huge ₹, Hindi |
| Charts and figures | `dataviz` | Wallet history, earnings |
| Code quality | `ponytail:ponytail-review`, `/code-review`, `mattpocock-skills:code-review` | Logic, safety, bloat |

Windows launcher for Impeccable:
`& "C:/Users/omkar/.claude/plugins/cache/impeccable/impeccable/4.13.1/skills/impeccable/scripts/impeccable.cmd" <verb>`

## 4. Rules that catch people out

- **Firebase chat:** copy `.env.example` to `.env.local` and add the Firebase web app values from the same project the backend uses. Enable Phone sign-in and add the local/deployed hosts to Firebase Auth's authorized domains. The backend uses Application Default Credentials for Firestore and verifies every REST and Socket.IO request with the Firebase ID token. New member profiles are initialized by the backend; professional accounts and companion profile links must be provisioned and approved by Xoto.
- **Motion:** `MotionProvider` uses `LazyMotion strict`, so use `m.*` from `motion/react-m`, never `motion.*`. The `domMax` feature set is loaded, so drag and layout animations work.
- **Gestures:** the dragged element follows a motion value with no spring while the finger is down. On release, a spring takes over, seeded with the finger's velocity. A drag must never also count as a tap.
- **Motion timing:** `onTapStart` arrives a frame late, sometimes after `onDragStart`. Reset drag flags on `onPointerDownCapture`.
- **Browser checks:** verify on `npm run build && npm start -- -p 3200`. A frozen test clock (Playwright `page.clock`) also freezes fades, so screenshots can come out blank.
- **Weight:** `/friends` sits just under the 200 KB first-load budget. Dialogs that open on a tap load through `next/dynamic`.
- **Colour:** bright, mood-coded colour across the whole site (see `docs/superpowers/specs/2026-12-06-bright-redesign.md`). Ink `#15202b` is the action colour; sky, tangerine, mint and sun are rooms and fills with ink text (`data-room`); `--mood-ink` or a `-deep` colour for coloured text on white. Re-run the contrast pairs when a colour changes. Colour is never the only signal.
- **Money:**
  - A swipe never spends.
  - Price, cancellation and privacy come before any phone number.
  - One ₹ price everywhere.
  - Billing maths lives only in `src/services/companions.ts` (`meter`, `settle`, `startProblem`), under tests.
  - Only an explicit Start may begin a paid chat. A page mount, a top-up or a reload never does.
  - Billing resumes only on an explicit Resume after a chat was left or topped up from zero.
- **Calm:**
  - No alarms, streaks, countdown pressure, "N people liked you", paid boosts or dating cues.
  - Urgent help is a quiet link to `/support`.
- **Data:** companion/professional catalogue cards may still be demo content; authenticated chat requests, notifications, conversations and messages are stored by the backend in Firestore. Screens reach data only through `src/services/*`.
- **Agora voice:** run `npm run dev` and open `/agora/voice-test` for a development-only two-browser media check. Generate a Console temporary token per numeric UID, use the same channel in both browsers, and never enter the App Certificate. Production therapy calls use backend-issued tokens and require an active persisted `audio` service session; current therapy bookings are browser-local and do not yet create those records.
- **Desktop is its own design,** not a stretched phone. Example: the companion deck is a swipe stack on phones and a card with a fanned "up next" hand on desktop.

## 5. Where things live

```
src/app/(app)/friends/            companion deck, chat
src/components/companions/        Deck, SwipeCard, Profile, SayHiSheet, ChatRoom, TopUp, ReturnToChat, AdultCheck, Backdrop; shared/Wordmark
src/components/landing/           landing parts (MoodRoom hero, MoodPicker, HowItWorks)
src/app/companions.css            mood tokens and sheet motion
src/services/companions.ts(+test) companions, moods, meter, wallet (mock)
docs/superpowers/specs/           one design doc per piece of work
docs/research/                    research notes with sources
```

## 6. Done means

- `npm run check` and `npm test` pass.
- The page was looked at in the browser:
  - phone and desktop, using real input;
  - reduced motion emulated.
- The Impeccable critique scored 32/40 or better on the changed routes, or the gap is named.
- The advisor was consulted before "done".
- Docs touched by the change are updated (spec, `DESIGN.md`, `PRODUCT.md`, this guide).
