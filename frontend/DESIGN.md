---
name: Xoto
description: Someone to talk it through with, in bright mood colours
colors:
  background: "#ffffff"
  foreground: "#15202b"
  ink: "#15202b"
  primary: "#15202b"
  primary-foreground: "#ffffff"
  pop-sky: "#5aa9ff"
  pop-tangerine: "#ff8a3d"
  pop-mint: "#35d6a4"
  pop-sun: "#ffd23f"
  sky-deep: "#0b57b7"
  tangerine-deep: "#a84300"
  mint-deep: "#00694a"
  sun-deep: "#6e5200"
  muted: "#eaf3ff"
  muted-foreground: "#4a5663"
  border: "#d6e0ec"
  input: "#7a8796"
  destructive: "#b3261e"
  selection: "#ffd23f"
typography:
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontWeight: 800
  body:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontWeight: 500
rounded:
  field: "12px"
  card: "16px"
  feature: "32px"
  pill: "9999px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.pill}"
    height: "56px"
  button-primary-disabled:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.muted-foreground}"
  field:
    backgroundColor: "{colors.background}"
    rounded: "{rounded.field}"
    height: "52px"
---

# Design System: Xoto

> **6 Dec, second redesign (the user's call):** the whole site moves from calm teal to bright, mood-coded colour in the spirit of Bumble BFF and Snapchat (energy only; no marks, no yellow-as-brand). It overrides the earlier "calm, low-chroma" decisions. See `docs/superpowers/specs/2026-12-06-bright-redesign.md`.

## Overview
**Bright, friendly, still safe.** One product for talking to a companion or a professional, in India, mostly on a phone. Colour does the attracting; wording stays plain and nothing is alarm-styled. Help is a quiet link, price comes before commitment, and nothing pressures.

## Colors

**Ink `#15202b` is the action colour**: primary buttons, selected chips and the price band are ink with white text (16:1). The four brights are rooms and fills, never body text. **They colour therapy and the landing bands only; companions use the one scheme below.**

| Mood | Bright | Deep (text on white / pale tint) | Use |
|---|---|---|---|
| Unwind | sky `#5aa9ff` | `#0b57b7` | quiet, slow talk |
| Light and fun | tangerine `#ff8a3d` | `#a84300` | films, games, jokes |
| Talk it out | mint `#35d6a4` | `#00694a` | venting, a long day |
| Learn and practise | sun `#ffd23f` | `#6e5200` | English, careers |

- **Contrast (computed):** ink on sky 6.7, tangerine 7.0, mint 8.9, sun 11.4; deep colours on white 6.1-7.3; on their own pale tint 4.7-6.4; white on ink 16.5. `#4a5663` muted text is fine on white and pale sky, so it never sits on a bright: `[data-room]` forces ink text there.
- **Tokens:** `--mood-bg` (room, full strength), `--mood-soft` (chip tint), `--mood-ink` (deep text). Set with `data-mood` in `src/app/companions.css`.
- **Companions (7 Dec): one scheme, not four.** Room yellow gradient, portrait ground tangerine `#ff8a3d`, ink and white; `--mood-*` are all the same values. Mood is a filter, never a colour. The four-colour table above applies to therapy and the landing bands only.
- **Landing (7 Dec): solid colour everywhere; the only fade is the grid's own bottom-edge mask.** The hero ground is `GridPulse` (`src/components/ui/grid-pulse.tsx`, supplied by the user): a fine yellow hairline grid (sun at 45%) that lights cells in vivid colour, every hue of the wheel (turning corner to corner, each cell straying up to 80 degrees), where the pointer passes and lets go a moment later; two cells light on their own each beat; one canvas, asleep when nothing is lit, paused off screen, still under reduced motion. The headline, subhead, buttons and help link are marked `data-grid-avoid` and sit in a white text halo, and the light holds back from every line of them. The headline is `AnimatedTitle` (`src/components/ui/animated-hero.tsx`): "Someone to talk to when you're" plus one word that turns over every 2.4 s on a solid pill in a mood colour (tired sky, bored sun, wound up tangerine, curious mint; ink text), slid in with a soft spring; assistive tech reads one stable sentence. Below it, three phones in the Nara manner (real iPhone mockups from `public/mockups/*.webp` with our screens baked in; chat and deck tilt in behind the profile, dealt in once). The page bands are as before (bright). Photos carry their words on a solid ink plate, never a scrim. The footer is ink: wordmark, three short link groups, the demo notice and a quiet Urgent help link.
- **Therapy** uses the same palette more quietly: white pages, pale tints, ink buttons, mint for "Available now", sun for a selected choice.
- **No violet or lavender.** The mood is always also written as a word.
- **Room motion (companions):** two soft white discs drift slowly on the yellow room; still under reduced motion. The old per-mood press flood is gone.

## Typography

Bricolage Grotesque (display, 700-800, tracking -0.03em) for headings and the `display` class; Figtree for the rest, bold for controls. Inputs are 16px or larger. Changing numbers use tabular figures. The wordmark is "X" + a sky disc + "t" + a tangerine disc; the discs hop on hover. Each disc is an eye with an ink pupil (`src/lib/eyes.ts`). **The pupils are never centred:** they sit on the rim, at rest looking down and right, and travel round it, never across the middle. On mouse devices they glance toward the pointer, and they blink once when a step completes (request sent, payment done, application sent). Touch and reduced motion keep the resting look; no blink under reduced motion. Anything marked `data-still` (urgent help, report forms) removes the pupils. The loader (`Loading` in `shared/ui.tsx`) is the same two discs, without pupils, circling each other once every 1.1 s; under reduced motion they only pulse.

## Layout

Mobile first at 390px, checked at 1440x900. Reading column about 30rem. Onboarding splits at 1024px into an ink panel and the step column, pinned from the top so headers hold still. On phones the primary action sticks to the bottom.

## Elevation & Depth

Cards float: a soft ink shadow under the swipe card (`0 28px 60px -18px ink/55%`), and a dark ink scrim (to 96%) at the bottom of every portrait carries white text. Primary pills carry a light shadow and lift 2px on hover. Everything else is flat.

## Shapes

Pills for buttons and chips, 12px fields, 16px notes, 24px prompt cards, 28px swipe card, 32px feature cards, 2.6rem phone frames. Round 48-68px action buttons.

## Components

- **Choice card:** a real radio; fills sun yellow with a tick and an ink border when picked.
- **Chip:** a real checkbox or radio, 44px tall.
- **Primary button:** one per screen. Disabled is muted and readable, with the reason written beside it.
- **Progress:** segments that fill, labelled "Step n of m" for screen readers.
- **Person card:** professional and companion share one: portrait with an online dot, name, kind, detail, price and status in words. The whole card is one link; "View" is only a cue.
- **Portraits:** DiceBear Lorelei by Lisa Wischofsky (CC0), calm expressions, one solid ground each; companions all on tangerine. The deck uses its own `-card` crop, head high and small. Photographs replace them later.
- **Switch:** a full-width labelled row with a track and thumb; the words say the state.
- **Meter and receipt:** labelled figures in tabular numerals; never colour alone. Time left is given in whole minutes, with no seconds countdown and no warning colour.
- **Swipe card (7 Dec, Tinder/Bumble anatomy):** the portrait fills the card; a dark scrim carries the name in display type, an Online pill, "Companion · not a therapist", a line of their own words, glass topic chips and the price; an info button sits at the bottom right. Stamps are outlined, rotated PASS and SAY HI (sun yellow). Feel: the card pivots from below (`50% 110%`), tilts to 10° at the commit distance (40% of its width), buzzes where the phone supports it (after the first touch), and a flick leaves at the speed it was thrown; a button or key gets the gentle default. No fade on drag. Below it: round white buttons with coloured icons (Undo, Pass, Say hi, Profile), each captioned. No hearts, no star, no boost. Motion: the top card follows the finger, the next one rises with it, and "Pass" or "Say hi" is written on it. Buttons and keys do everything the gesture does.
- **Age tick:** one labelled checkbox, "I'm 18 or older", above the first Start button; asked once.
- **Paused chat:** said in words, with a link back, on the deck and the help page.
- **Top-up chips:** three amounts in a row, shown wherever the balance blocks a chat, with the demo note under them.
- **Blocking and reporting:** the meter is held while either is open. Blocking is confirmed inline. The destructive fill is used only on the confirming button.
- **Motion:** steps slide 24px in the direction of travel, about 240ms in total, the old one gone first. One authored moment: the companion card assembling on its first preview on a phone. Reduced motion removes movement.

## Do's and Don'ts

- Do label companions "Companion, not a therapist".
- Do show a text reason for anything disabled.
- Don't add eyebrow labels, gradient text, ads, marquees, auto-rotating carousels or dating cues.
- Don't use orange `#E76943` or cyan `#1fb6d5`.
- Don't ship source-site names, art or wording.

- **Profile (Hinge anatomy):** a 4:5 portrait with the name over a scrim, then their own words, two prompt cards (a small question, a large answer; the first on the mood colour), chips for mood, languages and topics, how a chat works, and a pinned bar: a round back button and Say hi with the price.
- **Slide to pay (therapy checkout, 7 Dec):** `SlideCommit` (`src/components/ui/slide-commit.tsx`) replaces the "Pay with UPI (test)" button. Ink track, white handle that follows the finger 1:1; past 85% (or a flick past half) it lands with a small dip and runs the payment; early release springs back. Success turns the track mint with "Paid", failure turns it dark red with "Payment failed", then it resets. Never gesture-only: a mouse or finger tap on the handle does nothing, Enter or Space on it pays, states are announced, and it is disabled while offline or paying. The failed-payment rehearsal stays a button below it. Top-up chips and Start chat are unchanged.
- **Rating (end of a companion chat, 7 Dec):** `PeekRating` (`src/components/ui/peek-rating.tsx` + `.css`, icons from Hugeicons) replaces the five number buttons. Five 40px stars, ink when set and white when not, on the yellow room. Pointing at a star lifts it and the ones before it and a small ink tip names it (Poor, Fair, Good, Great, Superb); on touch you press and slide across the stars. Tap the set star again, or press Backspace, to clear. A radio group underneath: arrow keys, Home and End, each star announced as "4 of 5, Great"; reduced motion drops the lift and the pop. Stored as before, `rating.<companion id>`.
- **Phones (landing):** no separate band any more; the three phones sit across the bottom of the hero (see Landing above).
