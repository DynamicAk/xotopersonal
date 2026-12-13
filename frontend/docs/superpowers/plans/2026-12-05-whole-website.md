# Whole website: build checklist

5 Dec 2026. Design: `../specs/2026-12-05-website-frontend-design.md`. All data mocked in `src/services/*`.

Decisions (user, 5 Dec): `/` is ONE blended landing page (separation rule dropped for that page). Companion look: dark, amber #FFB454. Therapy accent: teal #0F6B63. Find list: compact rows.

Unconfirmed policy text lives only in `src/content/policy.ts`, marked as placeholder.

- [x] 2 /therapy/find  - [x] 5 /therapy/login
- [x] / landing (therapy-only build redirects to /therapy)
- [x] shared: states, tab bar, policy, storage
- [x] services with tests: sessions state machine, call timer, companion meter
- [x] 3 profile  - [x] 4 request  - [x] 9 session  - [x] 10 summary  - [x] 12 pro
- [x] 1 therapy home  - [x] 7 signed-in home  - [x] 8 sessions  - [x] 11 me  - [x] 6 match
- [x] 13 explore  - [x] 14 profile  - [x] 19 chat  - [x] chats  - [x] 20 wallet  - [x] me
- [x] 21 hub  - [x] 15 signup  - [x] 16 become  - [x] 17 faq  - [x] 18 login
- [x] checks: npm run check, tests, greps, detector, 390 px pass
- Open: loud crisis pill in CrisisLink.tsx still to be made quiet (needs the user to allow the edit).
- Later: /impeccable critique per world, then /impeccable document
