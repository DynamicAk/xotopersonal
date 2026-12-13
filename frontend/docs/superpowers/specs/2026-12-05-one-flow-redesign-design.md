# One product, one flow: redesign

Status: approved by the user on 5 Dec 2026 (photos: placeholders; header help: quiet link). Replaces the two-worlds look and the two-door landing page.

## Intent
The user found the dark companion side and the therapy/companion split disjointed. The site should read as one product, with a landing page as informative as the two layout sources: people, photographs and things to interact with.

## Approaches
- **A. One product, two ways to talk (picked by the user).** One light look, one menu, one list of people, each labelled.
- **B. Therapy only.** Clearest, but loses the companion side. Rejected.

## Order of work
1. Landing page at `/`.
2. One light look for companion screens, one list of people, one header and tab bar.

## Look
Extend the therapy world: its teal, Fraunces and Quicksand. The day-to-evening landing look and the dark amber look both go.

## Landing page, top to bottom
1. Header: Xoto, People, How it works, Safety, Questions, Sign in, help link.
2. Hero: what it is, one main button, tall photo strips of people that widen on hover or tap.
3. "What's on your mind?": concern chips that filter a mixed preview of people from `src/services`.
4. Two ways to talk: a professional or a companion, side by side.
5. How it works: clickable steps beside a live phone mock of our own request, call and chat screens.
6. People: grid with photo, label and price.
7. What it costs: session price, and a minutes slider for companion chat.
8. Safety: registration numbers, conduct, report and block.
9. Join: as a professional or a companion.
10. Questions: accordion.
11. Closing action and footer.

Cut from the sources: all statistics, press logos, awards, partner logos, testimonials, city centres, services we don't offer, their photographs and words.

## Rules that hold
- Every companion card says "Companion · not a therapist", with "first minute free" beside the price.
- A professional's price is identical on card, profile and button.
- Conduct line and Report on profiles and start buttons.
- `NEXT_PUBLIC_WORLDS=therapy`: no companion card or link anywhere on `/`.
- No stock photographs of real people.

## Docs to update after approval
PRODUCT.md (the rule that therapy pages never promote companions), AGENTS.md and the clone brief (two-worlds wording).

## Checks
design-taste-frontend (copy lint, gate; conflicts with the rules above recorded as waivers), Impeccable (craft floor before edits, critique at 390x844 after, then document), advisor before and after the build.

## Open
- Source of the people photographs.
- The help link in the header.
