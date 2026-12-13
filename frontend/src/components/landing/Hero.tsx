import Link from "next/link";
import { WorldLink } from "@/components/shared/WorldLink";
import { HeroPhones } from "./Phones";
import { AnimatedTitle, type TitleWord } from "@/components/ui/animated-hero";
import { GridPulse } from "@/components/ui/grid-pulse";

/** A halo in the page colour, so a lit cell never crowds a letter. */
const guard = "[text-shadow:0_0_6px_#fff,0_0_14px_#fff,0_0_30px_#fff,0_0_50px_#fff]";

/** The four moods, as the words that turn over in the headline: tired (unwind), bored (light and fun), wound up (talk it out), curious (learn). */
const WORDS: TitleWord[] = [
  { text: "tired", bg: "bg-pop-sky" },
  { text: "bored", bg: "bg-pop-sun" },
  { text: "wound up", bg: "bg-pop-tangerine" },
  { text: "curious", bg: "bg-pop-mint" },
];

/** Landing hero: one headline and two ways in, centred, with the product in three phones across the bottom (cropped by the fold). The background is a fine yellow grid that lights up in the brand colours where the pointer passes; the words sit in a white halo and the light holds back from every line of them. */
export function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-white px-5 pt-10 text-pop-ink lg:px-10 lg:pt-16">
      <GridPulse />
      <div className="relative z-10 mx-auto w-full max-w-4xl text-center">
        <AnimatedTitle lead="Someone to talk to" before="when you’re" words={WORDS} className={`enter display ${guard} text-[2.4rem] leading-[1.02] font-bold tracking-[-0.03em] sm:text-[3.4rem] lg:text-[4.4rem]`} />
        <div data-grid-avoid style={{ "--delay": "150ms" } as React.CSSProperties} className="enter mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <WorldLink world="companion" href="/friends" className="flex min-h-14 items-center justify-center rounded-full bg-primary px-8 text-center text-base font-bold text-primary-foreground shadow-[0_14px_30px_-14px_rgb(21_32_43/0.5)] transition-colors hover:bg-primary/90">Meet companions</WorldLink>
          <WorldLink world="professional" href="/people" className="flex min-h-14 items-center justify-center rounded-full border border-pop-ink bg-white/70 px-8 text-center text-base font-bold text-pop-ink transition-colors hover:bg-white">See professionals</WorldLink>
        </div>
        <Link style={{ "--delay": "210ms" } as React.CSSProperties} href="/therapy/match" data-grid-avoid className={`enter mt-2 inline-flex min-h-11 items-center text-sm font-medium text-pop-ink underline underline-offset-4 ${guard}`}>Not sure, or something heavier? Help me choose</Link>
      </div>
      <div className="relative z-10 mt-6 lg:mt-8"><HeroPhones /></div>
    </section>
  );
}
