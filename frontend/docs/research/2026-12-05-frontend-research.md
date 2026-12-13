# Frontend research: companion & therapy website

5 Dec 2026 · Shared, commentable version: https://claude.ai/artifact/7VinDjo2xwVAr943uoXugh

> Since revision 2 (5 Dec), we clone Amaha's and RACF's layouts. The "Biggest problems" lists below are now the mandatory fix list, and the "Take" lists say what to keep.

## Summary

We are building one website with two front doors:

- a warm, social companion world;
- a calm, clinical therapy world.

It is phone-first, built in React and Tailwind, with therapy first. The incumbents leave a wide opening: rentacyberfriend scores 17/40 on usability and Amaha 22/40.

What we do better than both:

1. **Show safety where decisions happen.** Conduct rules, crisis help and Report sit on the profile and the start button, not in an FAQ or a 10 px footer.
2. **One honest price, everywhere.** Rupees on the card, the profile and the button. The free first minute is stated beside it, and the total and cancellation terms come before any phone number.
3. **People on the first screen.** Compact cards, five or more per phone screen, "available now" by default, no ads anywhere.
4. **Verification that can't be bought.** A free identity badge for companions, RCI or NMC registration numbers for therapists, and paid promotion (if ever) labelled as such.
5. **Plain words over diagnoses.** Feelings and situations first, an "I'm not sure" path, clinical tags behind the scenes.
6. **Text-first companions; voice and video therapy.** Companion chat is text-first. Therapy sessions are voice and video only (decided 5 Dec).
7. **Accessible by default.**
   - Every main button at 4.5:1 contrast or better.
   - 44 px touch targets.
   - No marquees.
   - Motion that respects reduced-motion settings.

## What the two source documents say

| Document | Product | How people talk | Timeline | Stack named | Money |
| --- | --- | --- | --- | --- | --- |
| Paid Chat Companion Platform (writeup, 28 Nov 2026) | Companion chat with verified adults, 18+, strictly non-sexual | Text first, voice later | About 10-week MVP, then about 8 weeks to launch | Flutter or React Native app (Android first), React admin, NestJS or FastAPI, PostgreSQL, WebSockets | Prepaid wallet, Rs 3-15/min set by companion, 30% commission, UPI |
| Counselling Platform 5-Day MVP Plan (PDF) | Therapy with professionals the team hires | Text, voice messages, voice and video calls | 5 days, 4 developers | React, Tailwind, Firebase, Agora Web SDK, Razorpay test mode | Verified test payment unlocks the session; server-side billing |

**Frontend days in the PDF (Member 1):**

1. Shell, routes, mock data.
2. Login and listing.
3. Session screens.
4. Connect real services, plus loading and error states.
5. Test on phone and desktop, permission and failure cases.

## Rentacyberfriend.com critique (17/40, Poor)

Reviewed 5 Dec 2026 at 390x844, logged out. Impeccable method: a design review plus an automated scan. 60 findings: 26 major, 26 minor, 8 polish.

Scores per heuristic:

| H1 | H2 | H3 | H4 | H5 | H6 | H7 | H8 | H9 | H10 |
|---|---|---|---|---|---|---|---|---|---|
| 2 | 2 | 2 | 2 | 1 | 2 | 1 | 1 | 2 | 2 |

**Biggest problems:**

1. **Ads pose as the product.**
   - Google auto-ads insert "Friendly companionship service" links inside companion bios.
   - A "Discover more" block styled like the site's own menu sits above the results.
   - An ad is pinned in the thumb zone.
2. **No person on the first phone screen.** Cards are about 608 px tall, so you see one person per screen.
3. **The price is a lure.** Cards show "From 0.10/min" with no currency; the profile's topic rates run up to 2.7x higher. The free minute and the wallet rule appear only in the FAQ.
4. **The main button doesn't act.** "Choose Topic & Call" only scrolls the page, then 5-7 identical "Call" buttons follow.
5. **Trust is muddled.**
   - "Verified" is sold inside a paid badge.
   - Paid ranking is disclosed in near-invisible text.
   - Report is a 16 px link behind login.
   - The no-romance rule lives only in the FAQ.
6. **Contrast fails.** White on cyan #1fb6d5 is 2.4:1, and the green "Online" text is 2.5:1. Dark mode breaks the search page.

**Take:**
- "Online now" as the default, with presence on every card.
- "Request to Talk" for offline people.
- Rates visible before login.
- Companion-set pricing.
- Random profile URLs.
- A public display name separate from the legal name.
- "Switch roles anytime".

**Leave:**
- Ads of any kind.
- Paid badges that look like verification.
- "From" pricing.
- A supply-first home page.
- Stock photos posing as profiles.
- Gender as the first filter.
- Vanity stats.
- Enabled call buttons on offline profiles.

## Amaha critique (22/40, Acceptable)

Reviewed 5 Dec 2026 at phone size, logged out, from the landing page to the phone-number step. Its automated scan timed out on every page, so the evidence comes from in-browser measurement. 51 findings: 13 major, 24 minor, 14 polish.

Scores per heuristic:

| H1 | H2 | H3 | H4 | H5 | H6 | H7 | H8 | H9 | H10 |
|---|---|---|---|---|---|---|---|---|---|
| 2 | 2 | 3 | 2 | 2 | 2 | 2 | 2 | 3 | 2 |

**Biggest problems:**

1. **Crisis help is buried.** It sits in 10 px footer text under a chat bubble, and "Self-harm" can appear as a scrolling tag with no safety routing.
2. **Phone number before the facts.** The OTP wall comes before the total, the cancellation rule or any privacy line.
3. **Booking forgets who you picked.** The slot screen shows no therapist, and the list order shuffles between visits.
4. **Self-diagnosis to start.** Filters and the quiz offer 27-33 clinical labels and no "I'm not sure" option.
5. **Credentials are hidden.** No RCI number is shown, and "Certified" and "Senior" are unexplained.
6. **Motion and contrast.**
   - An endless marquee ignores reduced-motion settings.
   - White on orange #E76943 is 3.2:1.

**Take:**
- The next free slot on each card.
- "Concerns I can help with" written in the client's voice.
- The quiz intro's reassurance block (time, confidentiality, human support, helpline).
- Bottom-sheet filters.
- A slot picker that opens on the first free date.
- A sticky booking button.
- An intro video.

**Leave:**
- Marquees.
- An unstable list order.
- Clinical filter labels.
- An OTP wall before the summary.
- Coupon codes the user has to remember.
- Crisis help only in the footer.
- HIPAA/GDPR seals instead of DPDP-aligned commitments.
- A 22-screen landing page.

## Best-in-class references

**Companion world:**

| Product | What we take |
|---|---|
| Airbnb | Photo-led cards with badge, rating and price |
| Uber | One live-status bar: the 60 s accept countdown, then the chat meter |
| Cameo | Price on the button; response time |
| WhatsApp | Chat habits Indian users already know |
| Hinge | Profile prompts, without dating cues |
| CRED | Tactile money moments |
| Google Pay | UPI top-up chips |
| Discord | Presence states |
| Duolingo | Warm empty states, without streaks |
| Stripe | Earnings statements |

**Therapy world:**

| Product | What we take |
|---|---|
| Headspace | Calm, one question per screen |
| Calm | Slow motion; breathing while waiting |
| Zocdoc | Next slots on the card |
| BetterHelp | Matching questionnaire |
| Practo | Rupees and registration numbers |
| Wysa | Persistent SOS |
| Cal.com | Slot picker |
| Apple Health | Calm data cards |
| Stoic | Pre-session note |
| Linear | Professional dashboard |

## Shared mobile-web craft

- **Layout and navigation:**
  - Bottom tab bar on phones (four tabs at most).
  - Bottom sheets for filters, top-up and booking.
  - View Transitions from card to profile.
- **Motion:**
  - Companion: springy, 150-250 ms.
  - Therapy: slow ease, 300-500 ms.
  - Reduced-motion is always honoured.
- **Performance:** under 200 KB of JS on first load, LCP under 2.5 s on 4G, AVIF/WebP images.
- **Touch, install and network:**
  - 44 px targets and safe-area insets.
  - Installable as a PWA.
  - A "reconnecting" bar; the meter is paused, never charging silently.
- **Fonts:** Devanagari pairs ready for Hindi.

## Patterns we refuse

- Spending streaks, "she misses you" pushes, countdowns on top-up.
- Dating cues: hearts, "girlfriend" framing, suggestive photos.
- Inflated stats.
- Ads.
- Price revealed after the chat starts.
- Real names or exact locations on companion profiles.
- Companion promos inside therapy.
- Celebratory feedback after hard moments.

## Payment and app-store rules

- **Apple 3.1.3(d):** live one-to-one services may take payment outside in-app purchase. Messaging that isn't live does not count.
- **Rentacyberfriend:** tops up on its website everywhere except US iOS.
- **Google Play:** age-restricted rules for anonymous and random chat apps apply from 26 Aug 2026. Our verified accounts are likely outside that category; legal should confirm.
- **Open question:** does Google Play require its own billing for per-minute companion chat in India?
- **Website:** Razorpay checkout, UPI first.

## Sources

- Team documents in this folder.
- https://www.rentacyberfriend.com/ (home, search, choose-signup, become-a-cyberfriend, FAQ), 5 Dec 2026
- https://www.amahahealth.com/ and https://www.amahahealth.com/therapy-psychiatry/lpexpt/2b3/?activeTab=therapist, 5 Dec 2026
- https://developer.apple.com/forums/thread/723322
- https://mjtsai.com/blog/2020/09/11/new-apple-store-guidelines-for-outside-payments/
- https://support.google.com/googleplay/android-developer/answer/17134731?hl=en
- https://cred.club/design
