# Onboarding implementation plan

> For agentic workers: executed inline (superpowers:executing-plans). The user said "build it"; commit only when asked.

**Spec:** ../specs/2026-12-05-onboarding-design.md
**Constraints:** no new dependencies; teal look; `NEXT_PUBLIC_WORLDS=therapy` shows no companion choice; synthetic people only.

- [ ] 1. `src/services/onboarding.ts` + test (test first): `isAdult(dob, today)`, `clampRate(n)` (5 to 50), `stepsFor(path, ready)`, `missingFor(step, draft, today)`, `resolveStep(path, wanted, draft, ready, submitted, today)`, `matchPeople(draft)` (concerns never lead to companions).
- [ ] 2. `LoginForm`: consent checkbox writes `xoto.adult`; `onDone()` replaces the done screen. `signOut` clears the draft and application.
- [ ] 3. `src/components/onboarding/`: Flow (URL steps, draft), Frame (phone bar and footer; desktop panel), talk steps, companion steps, preview card.
- [ ] 4. Routes: `/start`, `/therapy/match` reuses the talk steps; old login, signup and become pages become redirects; links updated; Hub shows "In review"; landing "Get started".
- [ ] 5. Verify: check, test, therapy build, browser at 390 and 1440 (Back, refresh, 18+, redirects keep `next`), greps, JS weight.
- [ ] 6. Design loop: copy lint, mobile-native, break-ui, layout shift, Impeccable critique/audit/motion/finish/document, ponytail-review, advisor.

Review focus: under-18 date; step typed into the URL; refresh mid-flow; unreadable or huge photo; storage full.
