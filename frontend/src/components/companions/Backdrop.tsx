"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";

/**
 * The room behind the deck, the chat and the hero: one full-strength colour per mood. It changes with the mood.
 * With an `origin` the new colour floods out from that point (a press); without one it crossfades.
 */
export function Backdrop({ mood, origin }: { mood: string; origin?: { x: number; y: number } }) {
  const flood = origin ? `circle(0px at ${origin.x}px ${origin.y}px)` : undefined;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <AnimatePresence initial={false}>
        <m.div
          key={mood}
          data-mood={mood}
          className="absolute inset-0"
          initial={flood ? { clipPath: flood } : { opacity: 0 }}
          animate={flood ? { clipPath: "circle(160% at 50% 50%)" } : { opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.5, delay: flood ? 0.4 : 0 } }}
          transition={flood ? { duration: 0.7, ease: [0.23, 1, 0.32, 1] } : { duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
        >
          <div className="room-colour" />
        </m.div>
      </AnimatePresence>
    </div>
  );
}
