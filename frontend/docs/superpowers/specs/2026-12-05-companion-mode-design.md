# Companion mode rework: design

**Discarded 6 Dec:** the code this describes was removed. Companion mode will be rebuilt from a new design.

Date: 5 Dec 2026. Status: approved and built.

## Why

The companion screens work but feel unfinished next to the landing page and `/start`: thin on desktop, a crowded paid chat, a hub that looks like a form. Success: each screen reads as a finished product at 390x844 and 1440x900, and the person always knows who they are talking to, what it costs, and how to stop.

Mode: Operate (people complete tasks). Visual world: the existing one (`DESIGN.md`). No new look, no new dependencies.

## Approaches

- A, polish in place: quickest, desktop stays thin.
- **B, rework the product screens (picked)**: fixes what feels unfinished.
- C, B plus a landing section: also changes the home page. Not picked.

## Screens

**List cards** (`/people`, match results)
- Professional and companion cards share one skeleton, so the Everyone list reads as one system.
- One link per card (the whole card), as the frontend spec requires; "View" stays as a visual cue only.
- Shorter. Companion card: portrait with an online dot, name, "Companion · not a therapist", topics and languages, price with "first minute free", online or offline in words.
- Target: five people on a 390x844 screen once scrolled to the results (spec checklist).

**Profile** (`/friends/c/:id`)
- Desktop: two columns. Left: large portrait, name, label, about, topic and language chips, "How a chat works" (you ask, they have 60 seconds to accept, first minute free, then per minute), ground rules with Report. Right: a card that stays in view with the price, a worked cost ("10 minutes costs ₹72"), the wallet balance, the minimum to start, the start button and the conduct line.
- Phone: one column; start button fixed at the bottom with the conduct line under it.
- Offline: says so in words, and offers "See who's online".
- Balance is known only in the browser. Signed out or age not confirmed: the card says so and the button leads to sign-in. The balance line keeps its height while loading.
- The worked cost comes from `meter`, so it cannot disagree with billing.

**Chat, before** (`/friends/chat/:id`)
- Who, price, what happens next, wallet with inline top-up, start button, conduct line, Report.

**Chat, asking**
- Portrait, one status line with the 60-second countdown, "The meter starts only if they accept", Cancel.

**Chat, live**
- Header: portrait, name, "Companion · not a therapist".
- Meter strip: time, spent, left. The free minute is shown as such. Warning at 2 minutes, pause at zero (as today).
- End, Report and Block always visible. End is outlined, so Send is the only filled button.
- Block asks first, and the meter freezes the moment Block is tapped: "Block Rhea? This ends the chat now. You pay ₹16 for the time before you tapped Block." Cancel resumes.
- A "Rhea is typing" cue before each mock reply. It is hidden from screen readers, because the message list already announces replies. It does not move under reduced motion.
- Desktop: messages in the middle, person, meter, safety actions and rules in a side panel.
- Added after review: the meter is also held, and sending paused, while a report is being written.
- Added after review: a link out of a live chat asks first and names the charge. Urgent help never asks. Leaving by any route records the chat and charges the time used.
- Crisis screen: unchanged.

**Chat, ended**
- A receipt: minutes, free minute, charged, balance now. Then optional rating, optional tip, Done, Report.

**Wallet** (`/friends/wallet`)
- Balance, top-up, and history grouped by day, money in and out told apart by sign and words.
- One line of help: how long the balance lasts across the cheapest and dearest companion, worked out with `meter`.
- Empty: says nothing has happened yet and links to who is online.
- Desktop: balance and top-up left, history right.

**Companion hub** (`/friends/hub`)
- A real switch (track and thumb, labelled, 44px) for online and offline.
- Incoming request: 60-second countdown, Accept, "Decline and go offline". Unanswered: it expires and says so.
- Accept starts a simulated chat with a running timer and End, Report and Block always visible. Today's tallies come from those timers: chats, minutes, amount billed to the other person (existing `meter` rules, at the rate from the saved application, else ₹8). The companion's share is shown as not decided. Tallies reset each day and survive a refresh.
- If a profile was submitted: its card (the existing `CompanionPreview`) and "In review".
- Desktop: switch and requests left, today and card right.

**Unchanged:** FAQ, crisis screen, landing page, professional profile, booking and dashboard screens.

## Rules that hold

- Placeholder portraits stay (no answer yet on synthetic faces; replaced on 7 Dec by illustrated faces). One slot per person in `src/content/photos.ts`.
- No ratings, review counts, verified badges or activity figures that the data does not have.
- No urgency, streaks, "waiting for you", hearts or swiping.
- Policy wording in `src/content/policy.ts` and its "[Placeholder]" marker stay as they are (open question for the owner).
- Price identical on card, profile, button and chat. Urgent help stays one tap away.
- `NEXT_PUBLIC_WORLDS=therapy` shows no companion screen, card or link.
- Loading, offline, busy and error states on each screen; 4.5:1 contrast, including disabled buttons; 44px targets; visible focus; reduced motion.

## Skills in the loop

- Impeccable: detector after edits, `critique` of profile and live chat at 390x844 (target 32/40), `audit`, `animate`, finish and motion reviewers, `document` if tokens or components change.
- Taste skill: copy lint on saved page HTML, one card and button system, hover and press feedback. Its page-layout rules and gate are for marketing pages and are not applied here.
- Emil: `animate` and `choreograph` for the switch, typing cue and state changes; `mobile-native`; `break-ui` on list, wallet and hub (long names, ₹99,999, Hindi, zero items); `fix-layout-shift`.
- `dataviz` for the hub's figures. Test-first for any new rule in `src/services`. `ponytail-review` before handover. Advisor at design, plan and end.

## Left to the builder

Component split, exact spacing and motion values, wording of helper lines.

## Not doing

Real backend, payments or presence; conversation starters; chat history replay; new illustrations; commits or pushes until asked.
