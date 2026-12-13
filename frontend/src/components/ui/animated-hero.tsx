"use client";

import * as React from "react";
import * as m from "motion/react-m";

export type TitleWord = { text: string; /** Solid background class for the word's pill. */ bg: string };

/**
 * A headline with one word that turns over on a timer: the word slides out
 * and the next slides in, each on its own solid pill. The words are drawn by
 * `motion` (the site's LazyMotion `m`), so no extra library ships. Reduced
 * motion is handled by the site's MotionConfig, which drops the slide and
 * keeps a fade.
 *
 * Built so the page does not move or lose its words:
 * - an invisible copy of the longest word holds the pill's height, and its
 *   width on phones, where the word always sits on its own line; from `sm`
 *   up the box follows the current word, so the line stays centred and the
 *   words keep a steady gap to the text before them;
 * - assistive tech reads one stable sentence (the first word), never the loop;
 * - `data-grid-avoid` marks the static text and that sizer for the grid
 *   behind it, and the sliding words are left out so their off-screen
 *   resting places do not clear cells.
 */
export function AnimatedTitle({
  lead,
  before,
  words,
  interval = 2400,
  className,
}: {
  /** The first line, which never changes. */
  lead: string;
  /** The words before the turning one, on the second line. */
  before: string;
  words: TitleWord[];
  interval?: number;
  className?: string;
}) {
  const [at, setAt] = React.useState(0);
  React.useEffect(() => {
    const timer = setTimeout(() => setAt((at + 1) % words.length), interval);
    return () => clearTimeout(timer);
  }, [at, words.length, interval]);

  // Each pill's width, measured, so the box can follow the word on screen.
  const pills = React.useRef<(HTMLSpanElement | null)[]>([]);
  const [widths, setWidths] = React.useState<number[]>([]);
  React.useEffect(() => {
    const read = () => setWidths(pills.current.map((el) => el?.offsetWidth ?? 0));
    // Observing fires once straight away, so the first read needs no call of its own.
    const watch = new ResizeObserver(read);
    for (const el of pills.current) if (el) watch.observe(el);
    return () => watch.disconnect();
  }, [words.length]);

  const longest = words.reduce((a, w) => (w.text.length > a.length ? w.text : a), "");
  return (
    <h1 className={className}>
      <span data-grid-avoid className="block">{lead}</span>
      <span className="block">
        <span data-grid-avoid>{before}</span>{" "}
        <span
          style={{ "--word": widths[at] ? `${widths[at]}px` : undefined } as React.CSSProperties}
          className={`relative inline-block overflow-hidden py-[0.06em] align-bottom sm:w-[var(--word,auto)] sm:transition-[width] sm:duration-500 sm:ease-out`}
        >
          <span data-grid-avoid aria-hidden className="invisible block px-[0.3em] whitespace-nowrap">{longest}</span>
          <span className="sr-only">{words[0]?.text}</span>
          <span aria-hidden className="absolute inset-0">
            {words.map((w, i) => (
              <m.span
                key={w.text}
                className="absolute inset-x-0 top-[0.06em] flex justify-center"
                initial={false}
                animate={at === i ? { y: "0%", opacity: 1 } : { y: at > i ? "-120%" : "120%", opacity: 0 }}
                transition={{ type: "spring", stiffness: 50 }}
              >
                <span ref={(el) => { pills.current[i] = el; }} className={`rounded-[0.3em] px-[0.3em] whitespace-nowrap [text-shadow:none] ${w.bg}`}>{w.text}</span>
              </m.span>
            ))}
          </span>
        </span>
      </span>
    </h1>
  );
}
