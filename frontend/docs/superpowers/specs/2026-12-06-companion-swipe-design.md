# Companion mode, rebuilt: swipe and mood colour

Date: 6 Dec 2026. Status: building. **The colour parts (low-chroma moods, "no Bumble yellow", the Moods table) are superseded by `2026-12-06-bright-redesign.md`.** The user asked for it directly ("start cooking"); the calls marked *my call* can be vetoed.

## Intent

The user wants companions to feel breathtaking, using Bumble's swipe approach and colour that sets the mood. It replaces the discarded first companion mode (commit `733726a`). Therapy keeps its current look; it gets the same treatment later.

## Decided by the user (6 Dec)

- A Bumble-style swipe deck: left and right.
- Colour used to set the user's mood, grounded in colour science.
- Premium motion: shadcn, Motion, and Spline where it fits.
- Companions first; therapy later.

## Calls (mine, vetoable)

- **Swipe meanings:**
  - Left is **Pass**. Right is **Say hi**, which opens the price sheet.
  - A swipe never spends money. Only the Start button inside the sheet starts the paid flow.
  - Undo brings back the last passed card.
- **No dating cues:** no hearts, no Like/Nope/Match, no "It's a match" screen, no gender filter. Every card says "Companion · not a therapist", and topics and languages lead.
- **Bumble mechanics left out:** 24-hour expiry, paid boosts or super-swipes, "N people liked you" counts. They create pressure, which breaks the no-cortisol rule.
- **Colour science, not Bumble yellow.**
  - The evidence (Valdez & Mehrabian 1994; Wilms & Oberfeld 2018):
    - pleasantness rises with brightness;
    - arousal rises with saturation;
    - blues, greens and purples rate most pleasant, while yellow rates least.
  - The design:
    - four moods, each a **bright, low-chroma** palette;
    - the screen glides into the top card's mood;
    - Bumble's own precedent: it colour-codes its friends mode apart from dating.
  - The 5 Dec "one teal look" decision is revisited: teal stays the brand and the action colour, and moods tint the space around it.
- **Legibility never depends on the tint.** Text sits on white cards, and colour is never the only signal.
- **Spline:** no scene ships yet, because I can't author one and a community scene isn't ours to ship. Depth comes from Motion: tilt, layered cards and drifting mood light. A scene the user makes can load lazily later, after idle.

## Moods

| Mood | For | Background | Ink on tint |
|---|---|---|---|
| Unwind | quiet, slow talk | dusk blue `oklch(0.955 0.025 255)` | `oklch(0.42 0.1 258)` |
| Light and fun | jokes, games, films | peach `oklch(0.96 0.035 60)` | `oklch(0.45 0.12 40)` |
| Talk it out | a long day, venting | sage `oklch(0.96 0.03 160)` | `oklch(0.40 0.08 165)` |
| Learn and practise | English, careers | aqua `oklch(0.96 0.03 200)` | `oklch(0.40 0.08 215)` |

## Screens

- **`/friends`: the deck.**
  - A mood picker (All plus the four moods), then a card stack of three, with the top one draggable.
  - Card: portrait, name, online state in words, "Companion · not a therapist", mood, topics, languages, and "₹8/min · first minute free".
  - While dragging, the word "Pass" or "Say hi" fades in on the card.
  - Buttons: Undo, Pass, Profile, Say hi.
  - Keys work while focus is inside the deck: ← Pass, → Say hi, ↑ or Enter Profile, Z or Backspace Undo. A live region names the next person, and focus follows the new top card.
  - Say hi keeps the person on stage behind the price sheet (user's call). The deck moves on only if the chat starts: that person goes to the back of the queue, still there to find.
  - Pass moves on. After the last card the deck says "That's everyone for now", with "Show other moods" (when others are left) or "See professionals", and "Bring back the last one". It never restarts by itself.
  - A card carries the person's own "about" line on screens taller than 760 px.
  - A mood passed in from the landing is used once; after a choice in the deck, a reload keeps the choice.
  - Passes and the chosen mood last as long as the tab: a chat, another page, a mood change or a reload never brings anyone back. Blocked people leave the deck.
  - A language you share (from the onboarding answer) is called out on the card: "You both speak Hindi".
  - Desktop gets its own three-part layout: the mood rail on the left, the deck in the centre, and how it works plus the wallet on the right. The fan of who is next appears from 1248 px (78rem), where it fits.
- **Profile:** the card expands in place through a shared layout animation. It shows about, topics, how a chat works, ground rules, Report and Say hi.
- **Say hi sheet** (Base UI Drawer):
  - price, a worked cost, wallet balance, the 5-minute minimum to start, and the conduct line;
  - top-up chips inline when the balance is short;
  - an optional topic, which only fills the message box (`?topic=<index>`); nothing is sent for you;
  - "I'm 18 or older", ticked once, before the first companion chat (here or on the chat page's gate). A self-declaration until sign-in verifies age (*my call*);
  - a quiet Urgent help link, here and on the profile;
  - Start chat. Only this press sends a request: it arms the tab for that one chat, and opening the chat uses it up.
- **`/friends/chat/[id]`, in order:**
  1. A gate if the chat can't start (balance short, with top-up; away; blocked), so a typed link can't skip the sheet's checks. A visit that didn't come from Start (typed link, Back, Forward, reload) gets its own Start button. A top-up only tops up.
  2. Asking: "This can take up to a minute", "the meter starts only if they accept", and Cancel. No countdown. Offline says so, and nothing is accepted until you reconnect.
  3. Live:
     - the meter shows time, spent, and time left in whole minutes (no seconds countdown);
     - "₹8/min · first minute free" while it lasts, with no countdown of its own (user's call);
     - a calm warning at 2 minutes left and a pause at zero, both with top-up in place;
     - after a top-up on a paused chat, billing waits for "Resume · ₹N per minute";
     - only the messages scroll; the meter, input and End, Report and Block stay on screen;
     - Block is confirmed inline and says it can't be undone yet; the meter is held while Report or Block is open;
     - if another chat is paused, the gate says Start would end it and offers the way back;
     - every full-screen state says "Companion · not a therapist";
     - leaving loses nothing, the half-typed message included: the chat is kept in the tab until it ends and comes back paused, from Back, a reload, a link or Urgent help. The deck and the help page offer the way back. One open chat per tab: starting another ends it, and the sheet says so;
     - a typing cue before mock replies.
  4. Ended: a receipt (with paid minutes × rate) and an optional rating. After Block: no rating.

  Desktop puts the person, meter and safety actions in a side panel.

## Billing

The rules are unchanged from the product writeup: per-minute ₹, first minute free, a prepaid wallet, a 5-minute minimum to start.

The meter maths reuses the tested `meter()` from `733726a`:
- billing by started minute after the free one;
- never overdraws;
- held while blocking, reporting or offline;
- each minute leaves the wallet as it starts (`settle`), so Back, reload or closing the tab can't skip a charge;
- a returning chat can use only what it already paid plus the wallet as it is now (`resumeBalance`), and waits for Resume;
- `startProblem` is the one rule for whether a chat may start, used by the sheet and the chat page;
- `armStart` / `startArmed` / `spendStart`: a request needs its own Start, so no remount can begin a chat or a new free minute.

## Not now

- Companion-side hub and earnings.
- Chat history.
- The crisis screen (backend-flagged).
- Landing-page section.
- A Spline scene.
- Real UPI.

## Tuned to the research (6 Dec)

Source: `docs/research/2026-12-06-companion-swipe-references.md`, "What we should apply".

| Setting | Value |
|---|---|
| Commit | the drag passes 40% of the card's width, or a flick faster than 500 px/s in the same direction |
| Tilt | 0.2° per px, capped at ±12°; none under reduced motion |
| Spring | `visualDuration 0.35, bounce 0.15`, used for release, snap-back and the stack |
| Stack | scale 0.96 and 0.92; offset 10 and 20 px. The next card rises as the top card is dragged |
| Edge fade | past 60% of the commit distance the card's content fades, down to 0.6 so the name stays readable |
| Throw-off | a fade only, under reduced motion |
| Mood crossfade | 450 ms, colour only |
| Desktop fan | 4° per card; 4 cards, each showing a 44 px strip (the minimum target size) |
| Keys | ← Pass, → Say hi, ↑ Profile, Z or Backspace for Undo |

Verified on the production build:
- 100 px and the reverse drag (right, then back) snap back;
- 170 px and a quick 80 px flick pass;
- a right drag opens the sheet;
- Z undoes.

Also applied:
- Pass and Say hi show text and an icon on phones too;
- the Say hi stamp replaces the mood chip during a drag;
- the landing's mood carries into the deck through `/friends?mood=`.

Closed in the polish round (6 Dec): the rising next card (item 7), the edge fade (item 5), keys only while the deck has focus (item 10), a flat fan under reduced motion on the deck and landing (item 8), an honest end of the deck (item 18), the shared language and the topic starter (item 17).

Still open:
- tune the thresholds and the tilt on a real phone: the tilt reaches 12° by 60 px, well before the commit point;
- "shared interests" is only the shared language, because onboarding collects no interests;
- the landing below the hero: placeholder FAQ answers, page length, a second mood picker, and a "How it works" that covers therapy only;
- from the 6 Dec reviews, not done yet (the last independent score of `/friends` was 27/40, taken before the final fixes; target 32):
  - Back with the sheet or profile open leaves the deck;
  - People and the landing show no sign of a paused chat;
  - the landing can front someone already passed in the deck;
  - on very short screens the portrait is cropped, and a low-balance meter squeezes the messages;
  - there is no unblock list;
  - Report asks for free text and offers no next step;
  - nothing on screen backs up the landing's "verified adult";
  - Undo and Profile are unlabelled icons, and the arrow keys are not described to screen readers;
  - End chat is one tap and discards the messages;
  - on phones the mood chips scroll off screen with no cue;
  - there is no way to top up without picking a person;
  - the profile is a dialog, so it can't be swiped down;
  - "Get started" competes with the hero and leads to therapy;
  - the portraits are placeholders, and the reviews call them the biggest limit (7 Dec: illustrated faces are in; photographs still to come);
  - for the backend: how long a paused chat is held, and whether the free minute is per chat or per person.

## Landing hero (6 Dec)

- The question is "What kind of chat sounds good?", with a quiet "Not sure, or something heavier? Help me choose" link to `/therapy/match` (user's call).
- Hovering a mood previews it; only a click chooses it, and the chosen mood is what the deck opens on.
- No mood is chosen on arrival: the room is teal and "Meet companions" opens everyone. A chosen mood is kept for Back.
- The front card is the person the deck opens on. Cards show kind, price and "First minute free", and each opens its mood's deck.
- The copy says text chat, non-sexual.
- Reduced motion: a flat hand.
