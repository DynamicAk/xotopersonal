# Companion desk

7 December 2026. Built on the request "work on the companion interface". The calls below are mine and open to change.

## Intent

A companion opens Xoto to say they are around, answer a chat request inside 60 seconds, and look back at who they talked with. Sources: the companion screens in the product writeup, and CHT-3, CHT-4, CHT-8 and SAF-1/2.

## Approaches

1. **Three tabs: Home, Chats, Account.** Chosen. It covers what has data to show.
2. One longer Home with history underneath. Less code, but history buries the open chat and the rules.
3. A full set with Earnings, Schedule and Safety. The companion's share, the schedule and payouts are undecided, so those screens would be empty promises.

## Screens

- **Request bar:** member name, topic, 60-second clock, Accept and Decline. It sits above the tabs on every companion screen and leaves a note when answered or missed.
- **Home** (`/companion`): the heading states whether you are open or away; the switch; the open chat with End (asks first), Report and Block; today's chats, minutes and amount billed to members; the rules; your card.
- **Chats** (`/companion/chats`): the open chat, then the last 30 days, each with Report and Block or Unblock.
- **Account** (`/account`): the shared page.

## Look

The companion scheme only: yellow room, ink, white. `[data-desk]` turns the shared grey-blue boxes white. No alarm styling on the clock.

## Data

`services/desk.ts`, demo data in `localStorage`, for an applicant approved in this browser. A companion account on the chat server gets a link to the chat window instead; a real profile without request routes is told so. Billing uses `meter` from `companions.ts`. What the backend lacks is in `docs/backend-proposals.md`, section E.

## Out

No messages in a demo chat (a second chat room is not worth building), no payouts or earnings, no rate or schedule editor, no profile editing, no panic button (SAF-4), no sound or vibration.
