# Onboarding: one front door

Status: approved by the user ("build it", 5 Dec 2026) and built. Scope option A and "desktop and mobile" were picked by the user on 5 Dec 2026. Everything else here is a proposal unless marked "user".

## Intent
The user likes the onboarding in a competitor's phone app (layout reference only): one decision per screen, big tappable cards, visible progress, short guidance. Ours should have that feel, be better, look premium, and work as well on desktop as on a phone.

## Approaches
- **A. One route, `/start`, step in the URL (picked as builder's call).** One frame, one draft, browser Back works. 
- **B. A route per step.** Same behaviour, many near-empty files.
- **C. A dialog over the landing page.** Poor on phones, loses place on refresh.

## Rules that hold
- Teal look, Fraunces and Quicksand. No second theme.
- Never ship the source app's name, logo, mascot, wording or photos. Tips use a neutral icon and our words.
- Phone and 6-digit code only (existing `services/auth` mock). No Google or Apple buttons.
- Price, cancellation and privacy are visible before the phone field.
- Quiet "Urgent help" link on every step.
- Synthetic people only. India, ₹, UPI. No gender filter, no ads.
- 4.5:1 contrast, 44px targets, focus ring, 16px inputs, reduced motion honoured.
- No new dependencies.
- `NEXT_PUBLIC_WORLDS=therapy`: no companion choice, card or link; `/start` opens the talk path.

## Flows

### First screen: "What brings you here?"
Two large cards: **I want to talk to someone** and **I want to be a companion**. The chosen card turns deep teal with a tick. Under the cards: what it costs, cancellation, privacy. A link: "Already have an account? Sign in". It says you can do both later.

### Talk path (user: A)
1. Phone and code, with one checkbox: 18 or older, accept the rules.
2. What's on your mind? Concern chips, several allowed, or "I'm not sure".
3. Which language is easiest?
4. How would you like to talk? Voice, video, or text with a companion.
5. Your matches: people from `services`, each labelled, with price. "See everyone" goes to `/people`.

Steps 2 to 4 can each be skipped. Concerns never lead to companions.

### Companion path
1. Conduct, verification and payouts, then phone and code with the same checkbox.
2. Photo. Native file picker (`<input type="file" accept="image/*">`), resized in the browser.
3. About you: public first name, last initial, state, city, date of birth. Under 18 cannot continue, and the screen says why.
4. In your words: up to 300 characters, with the conduct line beside it.
5. Topics and price: pick topics, one price per minute (stepper, ₹5 to ₹50, placeholder range), "first minute free" beside it.
6. Languages: short searchable list of Indian languages and English.
7. Preview: your card exactly as people will see it, Edit on each part.
8. Submitted: what happens next, and a link to the hub, which shows "In review".

Progress shows steps 2 to 7 as six segments.

### Sign in (returning)
`/start?mode=signin`: phone and code, with the same checkbox, then `next` (checked by `safeNext`) or home. Professionals use this with `next=/therapy/pro`. There is no professional sign-up. Someone signed in who has not confirmed their age sees only the checkbox (needed before a companion chat).

In the therapy-only build the "text with a companion" choice is hidden too.

## Layout

Phone (390):

    [<]  ▰▰▱▱▱▱      Urgent help
    Heading
    one line of guidance
    [ the one decision        ]
    ...
    -------- sticks to bottom --------
    what is still missing, if anything
    [ Continue                 ]

Desktop (1024 and up): two columns. Left, a teal panel that changes with the step: portraits on the first screen, a running count of matching people on the talk path, the live companion card on the companion path. Right, the same step column (about 30rem) with Back and Continue under the content. No bottom tab bar on `/start`.

## Feel
- Steps slide forward and back in the direction of travel; reduced motion fades.
- Progress segments fill. The role card's colour and tick change together.
- Continue is never silently dead: it says what is missing.
- One authored moment: the companion's own card assembling in the preview.

## States
Every sending step has busy, error with retry, and offline. Refresh or Back keeps answers (draft in `xoto.onboarding`, cleared on submit or sign out). A step opened out of order goes to the first unfinished one. Signed-in people skip the phone step.

## Replaced
`/therapy/login`, `/friends/login`, `/friends/signup`, `/friends/become` redirect into `/start`, keeping `next`. Every link to them is updated. `/therapy/match` stays reachable without sign-in and takes the same step frame. The sign-in background stays as a slot in the desktop panel (`SIGNIN_BACKGROUND` in `components/onboarding/Aside.tsx`), because the user earlier asked to swap that image themselves.

## Not in this change
Google or email sign-in, professional sign-up, dashboard redesign, real photographs, policy wording, backend calls.

## Checks
- Test first, in `src/services`: age 18 check, step completeness, draft restore, price bounds.
- Skills: writing-plans, frontend-design, Impeccable craft floor before UI edits, design-taste-frontend copy lint, emil:animate and emil:choreograph, emil:mobile-native, emil:break-ui on the card, emil:fix-layout-shift, Impeccable critique (target 32/40 at 390x844, and a 1440x900 pass), audit, motion review, finish review, document (writes DESIGN.md), ponytail-review, advisor before and after.
- `npm run check`, `npm test`, therapy-only build, never-ship greps, JavaScript weight before and after.

## Open
- Final price range and policy wording.
- Real portraits.
- Whether sign-in should later offer Google.
