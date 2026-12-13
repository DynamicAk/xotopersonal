# Product

> **6 Dec:** companions were rebuilt.
> - **Phones:** a swipe deck. Left passes; right says hi and opens the price sheet. A swipe never spends money.
> - **Desktop:** a card with a fanned "up next" hand. Hover previews a mood; arrow keys work.
> - **Colour:** each companion carries a mood, and the room takes its colour.
> - **Spec:** `docs/superpowers/specs/2026-12-06-companion-swipe-design.md`. The "follows Rentacyberfriend" lines below are superseded.

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn/ui, from the AI website cloner template. Backend is FastAPI + PostgreSQL + WebSockets in `../backend`. Calls via Agora, payments via Razorpay test mode (UPI first). Screens reach them only through `src/services/*`, mocked until Day 4.

## Users

One product, two ways to talk, one shared account and engine.

- **Therapy world (`/therapy`), primary user:**
  - Who: a person in India, on a phone, possibly in distress right now. They may not know what help they need, and they are wary of cost and privacy.
  - Their job: reach a real, registered professional quickly and safely, without diagnosing themselves.
  - Crisis help is never more than one tap away.
- **Professionals:** hired by the team; pre-seeded `pro` accounts for the demo. They go online, accept requests and run sessions.
- **Companion world (`/friends`):** adults 18+ who want paid, per-minute, strictly non-sexual text chat with verified companions. Mock prototype, built after the demo.

## Product Purpose

**Therapy:**
- The client finds an available professional and requests voice or video.
- Once accepted, they pay for a prepaid block (50 min, one ₹ price), talk, and see a summary.

**Companions:** warm text chat with a visible meter, a ₹ wallet with UPI, a free first minute, and safety tools.

**Demo success:** a clean end-to-end therapy journey, using test accounts only, with no real patient care.

## Positioning

The layouts are deliberately familiar:
- therapy follows Amaha's structure;
- companions follow Rentacyberfriend's.

The brand, words, people and promises are entirely ours. We win where both fail, by putting safety and honesty at the point of decision:
- crisis help in the header;
- conduct line and Report on profiles and start buttons;
- one ₹ price everywhere;
- RCI/NMC registration numbers on therapists;
- verification that cannot be bought;
- plain, feelings-first words with an "I'm not sure" path;
- price, cancellation and privacy before any phone number.

Incumbent scores: Rentacyberfriend 17/40, Amaha 22/40.

## Operating Context

- Phones first (390x844): mid-range Android on 4G, UPI payments, phone-number OTP login.
- Web for now; a native app comes later.
- For the demo, both worlds live on one domain, split by path.
- Therapy sessions are voice and video only.

## Capabilities and Constraints

- Performance: under 200 KB gzipped JS on first load; LCP under 2.5 s on 4G.
- Accessibility: WCAG 2.2 AA, 4.5:1 contrast, 44 px targets, visible focus, `prefers-reduced-motion` honoured.
- Every async screen has loading, error, offline and busy states. Denied mic or camera gets a recovery screen.
- `NEXT_PUBLIC_WORLDS=therapy` builds the demo without the companion world.
- Fonts:
  - the whole site uses Bricolage Grotesque (display) with Figtree (body), from the 6 Dec bright redesign;
  - companions use Poppins with Inter, as RACF does;
  - all four are open-licensed Google Fonts.
- Undecided:
  - cancellation, privacy, conduct and payout wording (placeholders in `src/content/policy.ts`);
  - the quiz questions (placeholders);
  - the final product name ("Xoto" is the working name).

## Brand Commitments

- One product, one look (decided 5 Dec, see `docs/superpowers/specs/2026-12-05-one-flow-redesign-design.md`): the teal therapy look everywhere, one list of people at `/people`, each labelled. The landing page at `/` presents both.
- Companions may appear beside professionals, always marked "Companion · not a therapist". Clinical concerns only ever lead to professionals.
- Urgent help is a quiet text link to `/support`, which holds the helpline number. No alarm styling anywhere.
- Professionals and companions don't get it in their header; theirs is under Account.
- No source-site name, logo, illustration, photo, copy, stat or script ever ships.
- Brand: "Xoto", text wordmark only, for now.

## Evidence on Hand

- Sources: the companion writeup and the 5-day therapy plan (team drive).
- Competitor critiques: `docs/research/`.
- Local downloads of both home pages: `reference/`, gitignored and for reference only.
- No real professionals, photos, testimonials or stats exist. Use synthetic people only and never invent stats.

## Product Principles

1. Crisis help is always reachable and never hidden in a footer or FAQ.
2. Facts before identity: price, cancellation and privacy come before any phone number.
3. People on the first screen. No ads, marquees, streaks, spending pressure or dating cues.
4. Plain words over clinical labels. Never make the person diagnose themselves.
5. Earn trust visibly: registration numbers, honest availability, stable ordering.

## Accessibility & Inclusion

- WCAG 2.2 AA.
- Users may be distressed, so keep cognitive load low, motion calm and targets large.
- Hindi and regional UI come in a later phase. Fraunces and Quicksand lack Devanagari, so plan a Devanagari pair then.
