# Companion Mode Rework Implementation Plan

**Discarded 6 Dec:** the code this describes was removed. Companion mode will be rebuilt from a new design.

> **For agentic workers:** executed inline in the session that wrote it.

**Goal:** The companion product screens read as finished on phone and desktop.

**Architecture:** Existing routes and look. New rules live in `src/services/companions.ts`, tested first. Screens stay in `components/friends`.

**Spec:** `docs/superpowers/specs/2026-12-05-companion-mode-design.md`

## Global Constraints

- No new dependencies. 4.5:1 contrast, 44px targets, focus-visible, reduced motion, offline and busy states.
- "Companion · not a therapist"; one ₹ price with "first minute free" on card, profile, button and chat.
- No ratings, badges, activity figures, urgency or dating cues. `policy.ts` wording unchanged.
- `NEXT_PUBLIC_WORLDS=therapy` shows no companion screen, card or link. Commit only when asked, with no assistant attribution.

## Review Focus

- Meter while Block is being confirmed: no charge accrues.
- Hub tallies from yesterday, or a broken saved value: today starts at zero.
- Wallet empty or huge (₹99,99,999): no overflow, sensible help line.
- Companion offline or blocked: no start button that leads nowhere.
- Signed out on the profile: sign-in, then back to the chat.

## Tasks

### 1. Rules (test first), `services/companions.ts`
- `billed(seconds, rate): number` = `meter(seconds, rate, Infinity).spent`; `billed(600, 8) === 72`.
- `affordableMinutes(balance, rate): number` = whole minutes from `meter`, free one included; `(100, 8) === 13`.
- `meterRuns({ live, crisis, paused, online, blocking }): boolean`; false when blocking.
- `HubDay { day, chats, minutes, billed }`, `hubToday(now: Date)`, `addHubChat(seconds, rate, now): HubDay`, `hubRate(): number` (saved application's rate, else 8).
- `byDay(history: Entry[], now: Date): { label: string; entries: Entry[] }[]` with "Today", "Yesterday", else a date.

### 2. List cards
- `components/shared/PersonRow.tsx`: one stretched link, "View" cue. `CompanionRow`, `ProfessionalRow` use it.

### 3. Profile
- `friends/c/[id]/page.tsx` two columns on desktop; `components/friends/StartCard.tsx` (client) for price, cost, balance, start.

### 4. Chat
- `ChatRoom.tsx`: before, asking, live (meter strip, End/Report/Block, block confirm, typing cue, side panel), receipt. Fix `disabled:opacity-50`.

### 5. Wallet and hub
- `components/friends/Wallet.tsx`, `components/friends/Hub.tsx`; `Account.tsx` keeps `Chats`.

### 6. Verify
- `npm test`, `npm run check`, therapy-only build probe, browser walk at 390 and 1440, worst-case data, reduced motion, layout shift, detector, never-ship greps, copy lint on saved HTML, Impeccable critique and finish/motion review, ponytail review, advisor.
