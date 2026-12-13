# Companions and landing, redone in the swipe-app idiom

Date: 7 Dec 2026. Status: built, awaiting review. The user said the companion part should be "completely like Bumble, Tinder or Hinge" and asked for a landing redesign from Awwwards-style references.

## Decided by the user (7 Dec)

- Same look and mechanics, **friend meanings**: no hearts, likes, match screen, star or boost. Stamps say PASS and SAY HI; the icon is a chat bubble.
- Portraits: the user will supply photographs later. Until then they are illustrated faces (DiceBear Lorelei, CC0), and the crop already fits a photo. One helper, `portrait(id)` in `src/services/companions.ts`, is the single place to switch; the deck's `-card` crop (`cardPortrait` in `SwipeCard.tsx`) applies to SVG only and falls away by itself.
- The bright checkpoint was committed first (5fe2eaf).

## One colour scheme for companions (7 Dec, second message)

The user: colour science is for therapy; **companions have one super-attractive colour scheme**, and the swipe-app layout should work as well on desktop as on phones.

- Companions: a single "sunburst" scheme: yellow room (gradient `#ffe46b` to `#ffb62e`), tangerine portrait grounds, ink and white. Moods remain as filters with words, no longer colours; the press-flood, the per-mood rooms and the colour discs are gone. This overrides the four-room scheme of `2026-12-06-bright-redesign.md` for `/friends`, the chat, the sheet and the landing hero.
- Therapy keeps the colour work (sky headers, mint availability, sun selection, ink buttons). The landing keeps its bands; its "How it works" (a therapy flow) is sky, its companion parts are yellow.
- Desktop: the fan is removed. Layout is rail (moods, wallet) | card stack | a live profile panel of the top person (about, prompts, chips, price note) so a wide screen is for reading. The chat panel is solid white on desktop.

## What changed

- **Card:** full-bleed portrait, ink scrim, name in Bricolage 800, Online pill, kind, about, glass chips, price, info button; aspect 7:10; round captioned action buttons (coloured -deep icons, 4.5:1 or better on white).
- **Profile:** Hinge scroll with prompts (`Companion.prompts`, two each, synthetic voice); pinned back + Say hi.
- **Landing:** hero fan cards now full-bleed with name overlay; new "Swipe. Peek. Talk." ink band with three phone screens built from the real card, profile and chat anatomy.
- **Desktop:** larger card (26rem), solid white right rail.

## Kept (checked in the browser)

A swipe never spends (right drag opens the sheet, wallet stays 100); keys, live region and focus follow; reduced motion is a fade with no tilt; passes persist; /friends is 197 KB gzip (limit 200).

## Not done

- Real photographs, multi-photo segment bars (one image per person, so none are faked).
- HowItWorks phone is still the emptier therapy mock; the other slabs below the phones are unchanged.
- Whether the landing bands should also fold into the two schemes (companions yellow, therapy calm) is the user's call.

## Polish pass (7 Dec): smoothness, reliability, continuity

- **Feel:** pivot from below, tilt spread over the whole commit distance (was maxed at 60 px), width read once per press (not per move), velocity-seeded throw on a flick, one haptic buzz at the commit point, the whole-card fade on drag removed (it repainted a large layer every frame). Replaces the earlier "edge fade" and "0.2° per px" rows.
- **Reliability:** every visible card loads eagerly and the next three portraits are preloaded; the profile and sheet code is warmed when the browser is idle (Say hi opens in about 60 ms on Slow 4G after that); `overscroll-behavior-x: none` is set while the deck is open (aimed at Chrome and Edge trackpad and Android overscroll Back; not tested on a device, and it cannot stop the iOS Safari edge swipe, a system gesture); three fast Pass presses advance exactly three cards; a cancelled touch snaps back with no sheet.
- **Continuity:** Back closes an open profile or sheet instead of leaving the deck (one history step per overlay; Start chat and Urgent help replace it, so Back from a chat lands on the deck in one press). Closes the spec's old open item.
- **Landing:** the three phones are dealt in once, a beat apart (the one orchestrated moment); the phone mock is faithful (card on the yellow room, ink Say hi); bands follow the rule (companion parts yellow, therapy parts calm); the hero fits the fan in the first 390 px viewport.
- **Not done:** landscape phones (844x390) still scroll to reach the buttons; the real-phone feel is unmeasured (headless Chrome is not vsync-bound).

## Calm landing

The user found the landing cluttered and not relaxing. Removed the hero mood buttons, the sticker and the saturated discs; the hero is now white with three slow flat discs (mouse pull on desktop, scroll slide on touch), and the page bands are pale tints. The user then ruled out gradients: every gradient on the site is now a solid colour (card scrims became ink plates, the yellow room is flat `pop-sun`, the chip-row fade mask is gone). References were thin (Framer cursor-mesh components and Contra wellness concepts; no Awwwards listing was opened); the recipe taken is slow easing, generous white space and one soft interactive layer.

Later the same day the user asked for the Framer cursor mesh gradient as the hero background, Nara-style phones in the hero, and a Nara-like footer, and said the rest of the page was fine as it was: the band tints and lighter headings from the calm pass were reverted, the "Swipe. Peek. Talk." band moved into the hero as three phones, and the footer became the ink SiteFooter. The mesh gradient is a deliberate exception to the no-gradients rule above.

## Hero ground: grid pulse (7 Dec, later)

The user replaced the mesh gradient with a supplied `GridPulse` component (yellow hairline grid that lights where the pointer passes) and asked for the text to be built around it so nothing loses visibility. Done: yellow hairlines by default; lit cells use the four brand hues by vertical band instead of the original full spectrum (our one-scheme rule); headline, subhead, buttons and link marked `data-grid-avoid` with a white text halo; `MeshGradient.tsx` deleted, so the site is solid colour again. Reduced motion leaves only the static grid.
