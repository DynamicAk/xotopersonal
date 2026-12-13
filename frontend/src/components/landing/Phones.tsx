import Image from "next/image";
import { Deal } from "./Deal";

// Real iPhone mockups (flattened PNG-style renders with our screens in them, public/mockups). Regenerate when the screens or photos change.
const PHONES = [
  { src: "/mockups/deck.webp", alt: "A companion card: Kabir, with topics and ₹7 a minute", place: "left-[3%] top-14 w-[8rem] -rotate-[9deg] sm:left-[8%] sm:top-20 sm:w-[12rem] lg:left-[9%] lg:top-28 lg:w-[15rem]", z: "z-10" },
  { src: "/mockups/chat.webp", alt: "A chat with Meher, with time and spend shown at the top", place: "right-[3%] top-14 w-[8rem] rotate-[9deg] sm:right-[8%] sm:top-20 sm:w-[12rem] lg:right-[9%] lg:top-28 lg:w-[15rem]", z: "z-10" },
  { src: "/mockups/profile.webp", alt: "A profile with a short intro and a prompt answered by Meher", place: "left-1/2 top-0 w-[10.5rem] -translate-x-1/2 sm:w-[15rem] lg:w-[17rem]", z: "z-20" },
];

/** The hero's three phones, the way app landing pages show them: the profile big in the middle, the deck and the chat tilted out on either side and lower, the bottoms cropped by the section. Each is dealt in once. */
export function HeroPhones() {
  return (
    <div className="relative mx-auto h-[21rem] w-full max-w-5xl sm:h-[27rem] lg:h-[31rem]">
      {PHONES.map((p, i) => (
        <div key={p.src} className={`absolute ${p.place} ${p.z}`}>
          <Deal as="div" i={i} className="w-full">
            <Image src={p.src} alt={p.alt} width={720} height={1486} loading="eager" sizes="(min-width: 1024px) 272px, (min-width: 640px) 240px, 168px" className="h-auto w-full drop-shadow-[0_36px_40px_rgb(21_32_43/0.3)]" />
          </Deal>
        </div>
      ))}
    </div>
  );
}
