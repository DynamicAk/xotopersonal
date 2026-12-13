# Companion swipe deck: references

6 Dec 2026 · Research for the companion rebuild: phone swipe deck, desktop "hand of cards", mood colours, motion values.

Numbers in [brackets] point to the Sources list at the end. Where we could not open a page (many help centres return 403 to automated fetches), the note says the claim comes from a search snippet. Values marked **proposal** have no published source; they are our judgement.

## Summary

- Bumble and Tinder both gate **undo** behind a subscription (Backtrack, Rewind). Free, always-there undo is an easy way to look calmer than both [1][12].
- The pressure mechanics are well documented: match expiry timers, paid "super" likes, "likes you" grids, boosts, reply limits. All go on our "avoid" list.
- Bumble kept friends visibly separate from dating with **colour**: BFF chats green, dating yellow [7]. That supports colour per mood, as long as colour is never the only signal (WCAG 1.4.1) [37].
- The colour research supports **low chroma** firmly. **High lightness** is supported for pleasantness but the two main papers disagree on whether it raises or lowers arousal [26][27].
- Motion values: sources put rotation at 0.2–0.25 °/px of drag, and commit on distance **or** velocity. Velocity units differ across sources, so be careful (table below).
- Motion's `reducedMotion="user"` drops transforms but keeps opacity and background colour. The mood crossfade can stay under reduced motion; tilt, throw and fan should not [42].

## 1. Swipe apps: cards, actions, undo, pressure

**Bumble (Date) and Bumble For Friends**
- Card contents: not verified from a primary source (Bumble's help pages returned 403).
- Actions: swipe left (no) or right (yes), with icon buttons at the bottom too. SuperSwipe is a paid extra; Mobbin has a flow where the remaining SuperSwipe count goes down after each use [21].
- Undo: **Backtrack**, an arrow in the top corner of the app, or two arrows next to the X on Bumble Web. It needs Boost, Premium or Premium+. It undoes left swipes only; a right swipe cannot be undone [1][2].
- First message: Opening Moves (prompts women set for their matches) has been removed. Now each person sends one opening message within **72 hours**, or the match expires. A plain "hi" gets a gentle nudge to be more personal, but it is not blocked [3].
- Extend adds time to a match's countdown: one free per day, unlimited on paid plans. Rematch for expired matches is paid [4].
- Friends vs dating: BFF began in 2016 as a mode in the main app, with friend chats shown in **green** and dating in **yellow** [7]. It became a standalone app in 2023, for platonic friendship only, where either person can message first [5]. It was relaunched in Sept 2025 with Groups, and one-to-one swiping kept. It is no longer offered in the US [6].
- In May 2026 Bumble announced it would phase out swiping in its dating app in favour of AI matchmaking [8]. We did not verify whether BFF follows.

**Hinge**
- No whole-card swipe. You like or comment on **one specific photo or prompt**; once sent, you do not see that profile again unless they match back [11] (secondary sources).
- Pressure: **Roses**, one free a week, the rest paid and required in Standouts; **Your Turn Limits**, which block new likes until you reply or end chats [10] (from search snippets; the help centre returned 403). The like control is a heart.

**Tinder**
- Like / Nope by swipe or buttons. **Rewind** brings back the last profile (Like, Nope or Super Like), for subscribers only [12]. Gold adds unlimited Likes, See Who Likes You, weekly Super Likes and a monthly Boost [13].
- Card extras: Passions (3–5 topics on the main photo, highlighted when shared) and Relationship Goals [16][15]. Badges such as "Nearby" and "New here" are in test markets [14].

**Timeleft**
- No profiles and no swiping. You take a short personality test, and an algorithm forms a dinner group of about six. The restaurant and your companions are revealed only days before [17]. This is the strongest example that matching can be **topic- and personality-first, not face-first**.

**Boo**
- Card contents: not verified from a primary source.
- Matching uses the 16 personality types; the actions are reported as **Love** or **Pass** [19] (review sites only, secondary). Friendship runs through "Universes", which are community spaces.

**Yubo**
- Friend-finding swipe: right to connect, left to skip; a mutual right becomes a **friendship**. Live streams are a second way in. Age is checked with facial age estimation. Paid extras include swipe history [20] (from search snippets and gov.wales; support page 403).

**Pressure mechanics to avoid (all sourced above)**
1. Match expiry countdowns and paid "Extend" or "Rematch" [3][4].
2. Undo behind a paywall [1][12].
3. Paid emphasis likes: SuperSwipe, Super Like, Roses, Boost [13][21][10].
4. "Likes you" grids and counts [13][23].
5. Reply quotas that block browsing (Your Turn Limits) [10].
6. Hearts, "match" language, a gender-first setup (Timeleft balances gender in its algorithm [17]; we should not expose it as a filter).

## 2. Desktop web

- **Bumble Web**, as documented in Bumble's help: the left and right **arrow keys swipe**, up and down **scroll the open profile**, and the icons under the card can be clicked. Backtrack is the two-arrow button beside the X [1][9]. The old "Bumble Web" article now redirects to "An update on Bumble web" (support.bumble.com, 403 for us), so the current status is **unverified**.
- **Tinder Web**, launched 2017 as "Tinder Online" without Boost or Super Like at first [18]. Tinder's accessibility statement says functions can be operated by keyboard but lists no keys [15]. One secondary guide gives ← Nope, → Like, ↑ Super Like [16b]; we **could not verify** this on a Tinder page. We could not see the logged-in layout, so we do not describe its side panel or card size.
- Other desktop deck patterns worth borrowing:
  - Motion's own **card stack** example and tutorial, both paid Motion+ content [44].
  - A CSS **3D card fan**: 4° per card, 1200 px perspective, origin at bottom centre, a 60 px lift on hover, 260 ms transitions [36].

## 3. Design archive references

We copy patterns only, no assets. "Listing" means we saw it only in search results; "opened" means we loaded the page.

| # | Reference | Takeaway |
|---|---|---|
| 1 | Mobbin, Bumble Android "Swiping to get matches" (9 screens): https://mobbin.com/explore/flows/a7a5918a-6e86-441e-9efe-f83a284767a2 | Card plus bottom button row; study spacing, not styling. Listing. |
| 2 | Mobbin, Bumble iOS "Superswipe a user": https://mobbin.com/explore/flows/fbacfca1-d9b3-4dc9-9c6a-fb3bc6ac9a6b | Paid token counter that ticks down: an anti-pattern. Listing. |
| 3 | Mobbin, Hinge iOS "Likes you": https://mobbin.com/explore/flows/25e85874-7456-4a1c-8461-e96d07c13944 | "Likes you" grid: an anti-pattern for us. Listing. |
| 4 | Mobbin, Hinge Android "Matching with a user": https://mobbin.com/explore/flows/93b63ac6-f901-4e3c-b709-ee6262d0cc34 | React to one item plus a comment; model for a "Say hi" starter tied to the card. Listing. |
| 5 | Mobbin dating category: https://mobbin.com/explore/mobile/app-categories/dating-app | Tagged Card and Carousel screens to compare stack depth. Listing. |
| 6 | Dribbble, Kim Berry "Card Swipe": https://dribbble.com/shots/6076102-Card-Swipe | Deck reshuffles so it never ends. We prefer an honest "that's everyone for now". Listing. |
| 7 | Dribbble, Zubko "Card Stack Manager": https://dribbble.com/shots/12202960-Interaction-27-The-Card-Stack-Manager | Four swipe directions. Shows why we keep two: fewer rules to learn. Listing. |
| 8 | Dribbble, shivani goel "Card stack UI interaction": https://dribbble.com/shots/3805859-Card-stack-UI-interaction | Card shadow tinted from the card's colour; use the mood hue for ours. Listing (page came back empty). |
| 9 | Dribbble, Josias Cunha "Cards Swipe Questionnaire": https://dribbble.com/shots/11629611-Cards-Swipe-Questionnaire | Swipe used for a non-dating task; reference for neutral labels. Listing. |
| 10 | Dribbble, Purrweb "Mood Tracker iOS": https://dribbble.com/shots/22037338-Mood-Tracker-Mobile-iOS-App | Neutral beige base plus one accent per mood: close to our tokens. Listing. |
| 11 | Dribbble, Purrweb "Mood Tracker App": https://dribbble.com/shots/21566652-Mood-Tracker-Mobile-App-iOS-Android | "Animated emotion change" between mood states. Listing. |
| 12 | Awwwards "Draggable Cards" (Studio Buitengewoon, live: ranomi.nl/keynotes): https://www.awwwards.com/inspiration/draggable-cards-ranomi-kromowidjojo | Tagged gallery, cards, drag, swipe; a desktop drag-card reference. Awwwards page opened, live site not; the takeaway is inferred from tags. |
| 13 | Awwwards "Stacked cards animation" (krugly.co): https://www.awwwards.com/inspiration/stacked-cards-animation-freelance-interface-designer | Scroll-driven stack of coloured cards (tags only). Awwwards page opened; mechanics not confirmed. |
| 14 | Awwwards "Drag, Gestures & Other Interactions" collection: https://www.awwwards.com/awwwards/collections/drag-interactions/ | Includes Active Theory's "Listening Together" for Spotify (drag to find connections) and the Lacoste colour interaction. Opened. |
| 15 | Awwwards "Color change" tag: https://www.awwwards.com/inspiration/color-change | Mode-driven colour themes. Listing; mechanics not confirmed. |
| 16 | CodePen, utilitybend "Fanned Card Deck": https://codepen.io/utilitybend/pen/qEOQoJe | Per-card angle from a CSS variable and `sibling-index()`; hover spreads by distance from centre. Listing (403); check browser support. |
| 17 | WeAreDevelopers "3D card fan": https://www.wearedevelopers.com/magazine/656-creating-a-3d-card-fan-with-css-transforms | Concrete fan values (4°, 1200 px, 260 ms). Opened. |
| 18 | Motion "React card stack": https://motion.dev/examples/react-card-stack | First-party Motion deck; tutorial is Motion+. Listing. |

Not found: godly.website now **redirects to recent.design** (checked 6 Dec). Searches of Land-book, Page Flows and Refero returned nothing relevant to card stacks or mood colour.

## 4. Colour and emotion

**Research**
- **Valdez & Mehrabian 1994** (Munsell chips, Pleasure-Arousal-Dominance model): saturation and brightness have strong, consistent effects, larger than hue [26]:
  - Pleasure = .69 brightness + .22 saturation.
  - Arousal = −.31 brightness + .60 saturation.
  - Most pleasant hues: blue, blue-green, green, purple-blue, purple, red-purple. Least pleasant: yellow and green-yellow.
  - Read for us: light and low-saturation colours are pleasant and low-arousal.
- **Wilms & Oberfeld 2018**: 62 people saw 30 colours on an LED display for 30 s each, with skin conductance and heart rate recorded [27]:
  - Arousal rose with saturation and with brightness, and from blue and green toward red.
  - Valence was highest for saturated, bright colours.
  - Effects come from all three dimensions together, not hue alone.
  - We read only the abstract and summaries, not the physiology results.
- **The conflict:**
  - Both papers say **higher saturation means more arousal**.
  - They disagree on brightness: lower arousal in Valdez & Mehrabian, higher in Wilms & Oberfeld.
  - Safe conclusion: keep chroma low. Lightness is good for pleasantness, but do not claim it calms.
- **Elliot & Maier** [28][29]:
  - Colour-in-context theory: a colour's effect depends on the context in which it is seen.
  - Studies must control hue, lightness and chroma.
  - Their 2014 review calls the field "nascent". Treat all of this as soft guidance, not proof that a palette calms anyone.

**Apps that set mood with colour**
- **How We Feel (Yale)**, built on the Mood Meter [30][31]:
  - Two axes: pleasantness and energy.
  - Four colour quadrants: red (high energy, unpleasant), yellow (high, pleasant), blue (low, unpleasant), green (low, pleasant).
  - Our "Unwind" and "Talk it out" sit in the low-energy space; sage fits Yale's green.
- **Apple State of Mind** (Health, iOS 17): a slider from very unpleasant to very pleasant, then words and categories. MacRumors reports the colours as purple (unpleasant), blue (neutral) and orange (pleasant) [32] (secondary).
- **Headspace**: the 2024 rebrand kept its signature orange and widened the palette to cover a range of emotions. Its faces now show stress and sadness, not only smiles [33] (design press).
- **Calm**: mood comes from full-screen **Scenes** (Nature, Water, Abstract), with day and night versions tied to light and dark mode [34].
- **Daylio**: five default moods (rad to awful), renameable, with colour themes [35]. We could not confirm per-mood colours.
- **Spotify**: tints the player from the album art. We found **no first-party source** for the algorithm, only reconstructions, so we cite none.

**Palette takeaways (proposals, derived from the sources above)**
- Background washes: OKLCH lightness 0.94–0.97, chroma 0.02–0.05. Card surfaces stay near-white. The mood hue appears in the wash, the card shadow and one chip. Low chroma follows from [26][27]; the exact numbers are a **proposal**.
- Keep peach at the lowest chroma of the four. Valdez & Mehrabian rate yellow and green-yellow least pleasant, and the warm hues are the most arousing in Wilms & Oberfeld [26][27].
- Hue meaning depends on context. MacRumors reports Apple's State of Mind uses purple for *unpleasant* [32], yet Valdez & Mehrabian rank purple among the *most pleasant* hues [26]. That is Elliot & Maier's context effect [28], and it bears on our lavender "Unwind": the label and copy carry the meaning, not the hue.
- Text never sits directly on a tint it depends on. Body text and buttons get ≥4.5:1 against the **worst** mood wash. The mood is named in text on every card (WCAG 1.4.1) [37].
- Background crossfade: 400–500 ms, ease-out, colour and opacity only. NN/g puts 400 ms as "very slow, for big moves" and >500 ms as a drag [39]; Material's long2 token is 500 ms for large transitions [40]. A wash is ambient, so the slow end fits. Exact value: **proposal**.

## 5. Motion

**Commit thresholds and units**

| Source | Distance | Velocity | Unit |
|---|---|---|---|
| react-tinder-card README [24] | `swipeThreshold` 300 in `'position'` mode (README: "300px") | Default mode is `'velocity'` with the same 300 | Velocity unit not stated |
| Emil Kowalski, Sonner toast [25] | `SWIPE_THRESHOLD` (value not given) | 0.11, "trial and error" | px/ms = **110 px/s** |
| Emil `gestures` skill [43] | ~40–50% of travel | `info.velocity > 500` in Motion | Implies px/s; Motion's drag page does not state units [41] |

- Commit on **distance OR velocity**, so a short fast flick counts [25][43].
- Rauno: destructive or consequential actions should fire **on release**, not mid-gesture. Changing direction should cancel [45]. Lightweight previews can react mid-gesture.

**Rotation, springs, stack**
- Rotation from drag:
  - GeeksforGeeks maps ±200 px to ±50°, i.e. 0.25°/px [46].
  - A Framer gist maps ±100 px to ±20°, i.e. 0.2°/px [47].
  - Edge fades map [−200, 0, 200] to opacity [0, 1, 0] [46].
- Release spring: the `gestures` skill example uses duration 0.5 and bounce 0.2. It keeps release bounce at 0.1–0.3, snap-back fast, and a button-triggered close at zero bounce. `dragElastic` ≈ 0.2 for rubber-banding [43].
- **Motion spring defaults disagree across its own docs.** The spring and transitions pages list stiffness 1, damping 10, mass 1, bounce 0.25; Motion's JS spring tutorial (https://motion.dev/examples/js-spring, seen only as a search result) says stiffness 100 [41][48]. Always set explicit values.
- Physics springs (stiffness, damping, mass) inherit gesture velocity. Duration springs (duration, bounce) do not, but `visualDuration` does [48].
- Stack depth (scale and offset per card behind): **no published value found**. Proposal below.
- Desktop tilt: no published value found. The fan article uses 1200 px perspective [36].
- Interaction details from the `gestures` skill [43]:
  - `touch-action` on the drag axis (`pan-y` for a horizontal deck, so the page still scrolls).
  - Gate hover with `(hover: hover) and (pointer: fine)`.
  - 44 px targets.
  - Test on a real 120 Hz phone.

**Reduced motion**
- WCAG 2.3.3 (AAA): motion triggered by interaction must be possible to turn off unless it is essential. Parallax is the named example. Techniques: C39 (CSS) and SCR40 (JS) [38].
- Motion `MotionConfig reducedMotion="user"` turns off transform and layout animation but keeps `opacity` and `backgroundColor`. Motion's advice: swap transforms on large elements for opacity [42].

## What we should apply

1. **Labels:** "Pass" and "Say hi", text plus icon on both buttons. No heart, no "Like", no "Match". Boo's "Love / Pass" and Hinge's heart show the dating vocabulary to avoid [19][11].
2. **Free undo, always visible**, one level deep (last Pass). Rivals paywall it [1][12]. "Say hi" needs no undo: it only opens the price sheet, and closing the sheet returns the card.
3. **"Say hi" fires on release only**, never mid-drag. Reversing direction before release cancels [45].
4. **Commit rule (phone):** `|offset.x| > 0.4 × card width` OR `|velocity.x| > 500` in the same direction as the offset. Otherwise snap back. The 40–50% and 500 come from [43]; Sonner's 110 px/s [25] is a toast floor and too twitchy for a card. Motion does not document `info.velocity` units [41]: log it on a device to confirm (likely px/s) before tuning. Test both on a real phone.
5. **Rotation:** 0.2°/px, the lower sourced value [47], capped at ±12° (cap is a **proposal**, for calm). Edge fade only past 60% of the commit distance (60% is a **proposal**; the fade mapping is from [46]).
6. **Springs, explicit:** release and snap-back `{ type: "spring", visualDuration: 0.35, bounce: 0.15 }` (**proposal**, a touch quicker and calmer than the source example of 0.5 and 0.2 [43]); throw-off inherits velocity with a physics spring; button-triggered actions bounce 0. Do not rely on Motion defaults, which disagree [41][43][48].
7. **Stack depth (proposal):** show 2 cards behind, scale 0.96 / 0.92, offset 10 / 20 px down. The next card animates up while the top card's drag progresses (Rauno: respond before the threshold, not after) [45].
8. **Reduced motion:** `MotionConfig reducedMotion="user"` only makes transform animations instant; the card still follows the finger and nothing fades by itself. Also use `useReducedMotion()` to swap the exit throw for an opacity fade and to drop tilt and fan rotation. The mood background crossfade stays [42][38]. Buttons remain the full path.
9. **Buttons always present.** The swipe is an extra (Bumble Web clicks and arrows) [9]. WCAG 2.5.1 requires a single-pointer alternative to path gestures; we did not open that page in this pass.
10. **Keyboard (desktop):** ← Pass, → Say hi (opens the sheet), ↑/↓ scroll the open profile as on Bumble Web [9], and Z or Backspace for Undo (**proposal**). Never map ↑ to a "super" action as Tinder reportedly does [16b]. Keys work only while the deck has focus; show key hints on the buttons.
11. **Desktop hand:** fan "up next" cards at 4° steps around a bottom-centre origin, with 1200 px perspective and a 260 ms lift on hover [36]. Pointer tilt on the centre card at most 6° (**proposal**), hover-capable pointers only [43].
12. **Mood wash:** background OKLCH L 0.94–0.97, C 0.02–0.05, crossfaded over 450 ms in colour only. Hover-preview from the fan uses the same rule [26][27][39][40] (numbers are a proposal).
13. **Peach gets the lowest chroma; sage and sky the most room.** Placing Unwind (lavender) and Talk it out (sage) in Yale's low-energy space is our **proposal**; Yale's own low-energy quadrants are blue and green [26][27][30].
14. **Contrast never depends on the wash:** body text and buttons sit on the card surface, checked at ≥4.5:1 against the darkest wash. Every card names its mood in text, with an icon [37].
15. **Never show:** expiry timers, "likes you" counts, paid emphasis likes, boosts, reply quotas, gender filters [3][4][10][13][21].
16. **Mood-first entry, like Timeleft's quiz:** the first screen asks how you want to talk, and the deck follows. Faces are not the opener [17].
17. **Card content:** borrow Tinder's Passions (3–5 interests, highlighted when shared with the viewer [16]), plus our price line with "first minute free" per the AGENTS.md hard rule. Following Hinge's react-to-one-item model, the "Say hi" sheet can offer a starter tied to the card's topic [11]; this application is our judgement.
18. **Honest end of deck:** "That's everyone for now", with a way to change mood. No endless reshuffle (archive ref 6).
19. **Colour as context, not identity:** like Bumble's green for BFF [7], each mood owns a hue, but layout, labels and copy carry the meaning.
20. **Build loop:** `emil:gestures` while building the deck, then `/impeccable animate <route>` and a 390x844 critique, per `docs/development.md`. The route is `/friends` (AGENTS.md).

## Sources

1. Bumble help, "I accidentally swiped left, can I undo it?" (redirects to support.bumble.com, 403; content from search snippets): https://bumble.com/help/undo-accidental-left-swipe
2. Bumble, "Bumble Boost: everything you need to know": https://bumble.com/en-us/the-buzz/bumble-boost
3. Bumble, "How conversations start on Bumble": https://bumble.com/en/features/opening-moves/
4. Bumble, "How to Extend a match": https://bumble.com/en-us/the-buzz/bumble-extend-match ; support, "Expired matches": https://support.bumble.com/hc/en-us/articles/28424238819357-Expired-matches
5. Bumble, "Everything you need to know about Bumble For Friends" (opened): https://bumble.com/the-buzz/bumble-for-friends
6. TechCrunch, BFF revamp (Sept 2025): https://techcrunch.com/2025/09/18/bumble-bffs-revamped-app-is-here-focusing-on-friend-groups-and-community-building
7. TechCrunch, "Bumble launches BFF" (2016; green/yellow from search snippet): https://techcrunch.com/2016/03/04/bumble-launches-bff-a-feature-to-find-new-friends
8. ABC13, Bumble phasing out swipe (May 2026): https://abc13.com/post/dating-app-bumble-ends-swipe-feature-introduces-ai-assistant-matchmaking/19100191/
9. Bumble, "Bumble Web: the same experience without your phone" (now redirects to "An update on Bumble web", 403): https://bumble.com/the-buzz/bumble-web-the-same-experience-without-your-phone
10. Hinge help, "What is Your Turn Limits" (403; search snippet): https://help.hinge.co/hc/en-us/articles/31662181659027-What-is-Your-Turn-Limits
11. Hinge help, "Matching": https://help.hinge.co/hc/de-de/articles/360011090134-Matching ; Bustle on Most Compatible: https://www.bustle.com/p/hinge-rolls-out-most-compatible-feature-to-get-you-off-the-app-on-a-date-asap-9687930
12. Tinder help, "Rewind" (403; search snippet): https://www.help.tinder.com/hc/en-us/articles/115004493323-Rewind
13. Tinder, subscription tiers: https://tinder.com/feature/plus
14. Tinder help, "Profile badges": https://www.help.tinder.com/hc/en-us/articles/14082909371917-Profile-badges
15. Tinder accessibility statement (opened): https://policies.tinder.com/accessibility ; TechCrunch, Relationship Goals: https://techcrunch.com/2022/12/14/tinder-launches-relationship-goals-feature
16. Tinder Passions (secondary): https://www.vidaselect.com/what-is-tinder ; 16b. VIDA Select, Tinder Online arrow keys (secondary, unverified): https://www.vidaselect.com/tinder-online/
17. Timeleft help, "How Timeleft works": https://help.timeleft.com/hc/en-150/articles/21421681409436-How-Timeleft-Works
18. TechCrunch, "Tinder unveils web version" (2017, opened): https://techcrunch.com/2017/03/28/tinder-unveils-web-version-of-the-app-called-tinder-online/
19. Boo on the App Store: https://apps.apple.com/us/app/id1498407272 ; review (secondary): https://www.datingscout.com/boo/review
20. Yubo support, "How to add a friend" (403; snippet): https://support.yubo.live/hc/en-us/articles/115003767811-How-to-add-a-friend ; gov.wales guide: https://hwb.gov.wales/keeping-safe-online/in-the-know/yubo
21. Mobbin, Bumble iOS Superswipe flow: https://mobbin.com/explore/flows/fbacfca1-d9b3-4dc9-9c6a-fb3bc6ac9a6b
22. Mobbin, Bumble Android swiping flow: https://mobbin.com/explore/flows/a7a5918a-6e86-441e-9efe-f83a284767a2
23. Mobbin, Hinge iOS Likes you flow: https://mobbin.com/explore/flows/25e85874-7456-4a1c-8461-e96d07c13944
24. react-tinder-card README v1.6.4 (opened): https://cdn.jsdelivr.net/npm/react-tinder-card@1.6.4/readme.md
25. Emil Kowalski, "Building a toast component" (opened): https://emilkowal.ski/ui/building-a-toast-component
26. Valdez & Mehrabian (1994), "Effects of color on emotions", J Exp Psychol Gen 123(4): https://pubmed.ncbi.nlm.nih.gov/7996122/
27. Wilms & Oberfeld (2018), "Color and emotion: effects of hue, saturation, and brightness", Psychol Res 82(5): https://pubmed.ncbi.nlm.nih.gov/28612080/
28. Elliot & Maier (2012), "Color-in-context theory", Adv Exp Soc Psychol 45, doi:10.1016/B978-0-12-394286-9.00002-0
29. Elliot & Maier (2014), "Color psychology", Annu Rev Psychol 65: https://pubmed.ncbi.nlm.nih.gov/23808916/
30. Yale Medicine, "The How We Feel app": https://medicine.yale.edu/news-article/the-how-we-feel-app-helping-emotions-work-for-us-not-against-us/
31. RULER, Mood Meter overview: https://rulerapproach.org/wp-content/uploads/2025/07/Families_MoodMeter_Overview.pdf
32. MacRumors, track mood with Apple Health (secondary): https://www.macrumors.com/how-to/track-mood-with-apple-health/
33. Print, Headspace identity: https://www.printmag.com/?p=767405 ; It's Nice That: https://www.itsnicethat.com/articles/italic-studio-headspace-graphic-design-project-250424
34. Calm support, Scenes: https://support.calm.com/hc/en-us/articles/360053428413-How-to-Use-Dark-Mode-Scenes-on-iOS-iPhone-iPad
35. Daylio: https://daylio.net/
36. WeAreDevelopers, "Creating a 3D card fan with CSS transforms" (opened): https://www.wearedevelopers.com/magazine/656-creating-a-3d-card-fan-with-css-transforms
37. W3C, Understanding SC 1.4.1 Use of Color: https://www.w3.org/WAI/WCAG21/Understanding/use-of-color.html
38. W3C, Understanding SC 2.3.3 Animation from Interactions: https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html ; C39: https://www.w3.org/WAI/WCAG21/Techniques/css/C39
39. NN/g, "Executing UX animations: duration": https://www.nngroup.com/articles/animation-duration/
40. Material 3, easing and duration tokens: https://m3.material.io/styles/motion/easing-and-duration/tokens-specs
41. Motion, drag (opened): https://motion.dev/docs/react-drag ; transitions (opened): https://motion.dev/docs/react-transitions
42. Motion, accessibility (opened): https://motion.dev/docs/react-accessibility
43. Emil Kowalski, `gestures` skill (opened): https://www.ui-skills.com/skills/emilkowalski/gestures
44. Motion, React card stack example and tutorial (Motion+): https://motion.dev/examples/react-card-stack , https://motion.dev/tutorials/react-card-stack
45. Rauno Freiberg, "Invisible details of interaction design" (opened): https://rauno.me/craft/interaction-design
46. GeeksforGeeks, Tinder swipe with framer-motion: https://www.geeksforgeeks.org/how-to-create-tinder-card-swipe-gesture-using-react-and-framer-motion/amp/
47. lintonye, Framer swipe gist: https://gist.github.com/lintonye/ae35342c5aa34a38e23f0803708560a5
48. Motion, `spring` (opened): https://motion.dev/docs/spring
