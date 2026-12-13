"use client";

import { animate, useIsPresent, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform, type MotionValue } from "motion/react";
import * as m from "motion/react-m";
import Image from "next/image";
import { Info } from "lucide-react";
import { useEffect, useRef } from "react";
import { MOODS, type Companion, portrait } from "@/services/companions";

export type Dir = -1 | 1;

// Commit rule from docs/research/2026-12-06-companion-swipe-references.md (item 4).
const COMMIT = 0.4; // share of the card's width past which a release commits
const SPEED = 500; // px/s: a flick in the same direction commits from any distance
const LABEL = 110; // px at which the Pass or Say hi label is fully shown
const TILT = 10; // degrees at the commit distance, pivoting from below the card like a held card
export type Exit = { dir: Dir; v: number }; // how the card leaves: the side, and the release speed in px/s (0 for a button or key)
const SPRING = { type: "spring", visualDuration: 0.35, bounce: 0.15 } as const;
// The stack: each card back is 4% smaller and peeks 10 px further below.
const scaleAt = (depth: number) => 1 - depth * 0.04;
const dropAt = (depth: number) => depth * 10;

/**
 * One companion card. Only the top card is draggable; the rest sit behind it in a stack.
 * The outer layer owns the card's place in the stack, the inner article owns the drag, so nothing is driven twice.
 */
/**
 * The deck's own crop: head high and small, because the ink panel covers the lower half of the card. A photograph
 * (any other extension) is used as it is.
 */
export const cardPortrait = (id: string) => portrait(id).replace(/\.svg$/, "-card.svg");

export function SwipeCard({ c, depth, lift, enterFrom, yours, onSwipe, onOpen }: { c: Companion; depth: number; lift: MotionValue<number>; enterFrom: Dir | 0; yours: string; onSwipe: (dir: Dir, v?: number) => void; onOpen: () => void }) {
  const top = depth === 0;
  const present = useIsPresent();
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const scale = useMotionValue(scaleAt(depth));
  const y = useMotionValue(dropAt(depth));
  const el = useRef<HTMLElement>(null);
  const width = useRef(360); // the card's width, read once when a press starts, never per move
  const armed = useRef(false); // true while the card is past the commit point, so the buzz fires once per crossing
  // The full tilt arrives at the commit distance, not before; flat when motion is reduced.
  const rotate = useTransform(x, [-150, 0, 150], reduce ? [0, 0, 0] : [-TILT, 0, TILT]);
  const pass = useTransform(x, [-LABEL, -24], [1, 0]);
  const hi = useTransform(x, [24, LABEL], [0, 1]);
  const chip = useTransform(hi, (v) => 1 - v); // the Say hi stamp takes the mood chip's place
  const mood = MOODS.find((mo) => mo.id === c.mood)!;
  const dragged = useRef(false); // a drag must never also count as a tap
  const commit = () => COMMIT * width.current;

  useEffect(() => {
    if (reduce) {
      scale.set(scaleAt(depth));
      y.set(dropAt(depth));
      return;
    }
    const grow = animate(scale, scaleAt(depth), SPRING);
    const rise = animate(y, dropAt(depth), SPRING);
    return () => (grow.stop(), rise.stop());
  }, [depth, reduce, scale, y]);

  useMotionValueEvent(x, "change", (v) => {
    if (!top || !present || !dragged.current) return;
    const far = commit();
    // The dragged card tells the one behind how far to rise.
    if (!reduce) lift.set(Math.min(1, Math.abs(v) / far));
    // One short buzz when the card crosses the point of no return, and none when it comes back (phones that support it).
    const past = Math.abs(v) > far;
    if (past !== armed.current) {
      armed.current = past;
      if (past && !reduce) navigator.vibrate?.(8);
    }
  });
  useMotionValueEvent(lift, "change", (p) => {
    if (depth !== 1) return;
    scale.set(scaleAt(1) + (1 - scaleAt(1)) * p);
    y.set(dropAt(1) * (1 - p));
  });

  return (
    <m.div className="absolute inset-0" style={{ scale, y, originY: 1, zIndex: 10 - depth }}>
      <m.article
        ref={el}
        data-card={c.id}
        tabIndex={top ? 0 : -1}
        inert={!top}
        aria-label={`${c.name}, companion. Press Enter or the up arrow for the profile.`}
        data-mood={c.mood}
        initial={enterFrom ? { x: enterFrom * 420, opacity: 0 } : { opacity: 0 }}
        animate={{ x: 0, opacity: depth > 2 ? 0 : 1 }}
        variants={{
          // Reduced motion: no throw, just a fade.
          // A flick leaves at the speed it was thrown; a button or key press gets the gentle default.
          gone: ({ dir, v }: Exit) => (reduce ? { opacity: 0, transition: { duration: 0.2 } } : { x: dir * 560, opacity: 0, transition: { x: { type: "spring", visualDuration: 0.38, bounce: 0, velocity: v }, opacity: { duration: 0.28, delay: 0.06 } } }),
        }}
        exit="gone"
        transition={SPRING}
        style={{ x, rotate, transformOrigin: "50% 110%" }}
        drag={top ? "x" : false}
        dragElastic={0.9}
        dragMomentum={false}
        onDragStart={() => { dragged.current = true; armed.current = false; }}
        onDragEnd={(_, info) => {
          const { offset, velocity } = info;
          const far = Math.abs(offset.x) > commit();
          const flick = Math.abs(velocity.x) > SPEED && Math.sign(velocity.x) === Math.sign(offset.x);
          const dir = far || flick ? (offset.x > 0 ? 1 : -1) : 0;
          if (dir === -1) return onSwipe(-1, Math.min(4000, Math.abs(velocity.x)));
          // Say hi keeps the person on stage behind the price sheet; so does a release that didn't commit.
          if (reduce) x.set(0);
          else animate(x, 0, { ...SPRING, velocity: velocity.x });
          if (dir === 1 && c.online) onSwipe(1);
        }}
        // Reset on the raw events: Motion delivers onTapStart a frame late, sometimes after the drag has begun.
        onPointerDownCapture={() => { dragged.current = false; width.current = el.current?.offsetWidth ?? 360; }}
        onKeyDownCapture={() => (dragged.current = false)}
        onTap={top ? () => !dragged.current && Math.abs(x.get()) < 6 && onOpen() : undefined}
        className={`absolute inset-0 touch-pan-y overflow-hidden rounded-[28px] will-change-transform bg-white shadow-[0_2px_4px_rgb(0_0_0/0.08),0_20px_36px_-16px_rgb(21_32_43/0.5)] select-none ${top ? "cursor-grab active:cursor-grabbing" : ""}`}
      >
        <div className="absolute inset-0">
          {/* The portrait fills the whole card, as on Tinder and Bumble. Illustrations for now; the crop already fits a photo. */}
          <div className="absolute inset-0 bg-[var(--mood-bg)]">
            <m.div layoutId={top ? `portrait-${c.id}` : undefined} className="absolute inset-0">
              <Image src={cardPortrait(c.id)} alt="" fill priority={depth < 3} draggable={false} className="object-cover object-[50%_20%]" sizes="(min-width: 1024px) 420px, 90vw" />
            </m.div>
          </div>
          {/* A solid ink plate carries the words (white on ink is 16:1); there are no gradients anywhere on the site. */}
          <div className="absolute inset-x-0 bottom-0 space-y-2 bg-pop-ink p-5 pr-16 text-white">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="display text-[2.1rem] leading-none font-extrabold tracking-[-0.02em]">{c.name}</h2>
              <p className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/25 px-2.5 py-1 text-xs font-bold">
                <span aria-hidden className={`size-2 rounded-full ${c.online ? "bg-pop-mint" : "bg-white/50"}`} />
                {c.online ? "Online now" : "Away"}
              </p>
            </div>
            <p className="text-sm font-semibold text-white/90">Companion · not a therapist · Texts in {c.languages.join(", ")}</p>
            {/* Their own words: the one thing on a card that is only theirs. Short screens keep the portrait instead. */}
            <p className="line-clamp-2 text-[15px] leading-snug text-white lg:hidden [@media(max-height:760px)]:hidden">{c.about}</p>
            <ul className="flex flex-wrap gap-1.5" aria-label="Talks about">
              {c.languages.includes(yours) && <li className="rounded-full bg-pop-sun px-3 py-1 text-xs font-extrabold text-pop-ink">You both speak {yours}</li>}
              {c.topics.map((t) => (
                <li key={t} className="rounded-full border border-white/40 bg-white/25 px-3 py-1 text-xs font-bold text-white">{t}</li>
              ))}
            </ul>
            <p className="pt-0.5 text-base font-extrabold tabular-nums">
              ₹{c.ratePerMin}/min <span className="font-semibold text-white/90">· first minute free</span>
            </p>
          </div>
          {top && (
            <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} aria-label={`Open ${c.name}’s profile`} className="absolute right-4 bottom-5 flex size-11 cursor-pointer items-center justify-center rounded-full border-2 border-white/80 bg-white/20 text-white">
              <Info aria-hidden className="size-5" />
            </button>
          )}
        </div>
        <m.span style={{ opacity: chip }} className="absolute top-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-extrabold text-pop-ink shadow-sm">
          {mood.label}
        </m.span>
        {/* Stamps, as on Tinder: outlined, rotated, one per side. They say Pass and Say hi, never like or nope. */}
        <m.span aria-hidden style={{ opacity: pass }} className="absolute top-8 right-5 rotate-[14deg] rounded-xl border-[5px] border-white px-3 py-1 text-3xl font-extrabold tracking-wide text-white uppercase [text-shadow:0_2px_12px_rgb(21_32_43/0.55)]">
          Pass
        </m.span>
        <m.span aria-hidden style={{ opacity: hi }} className={`absolute top-8 left-5 -rotate-[14deg] rounded-xl border-[5px] px-3 py-1 text-3xl font-extrabold tracking-wide uppercase [text-shadow:0_2px_12px_rgb(21_32_43/0.55)] ${c.online ? "border-pop-sun text-pop-sun" : "border-white text-white"}`}>
          {c.online ? "Say hi" : "Away"}
        </m.span>
      </m.article>
    </m.div>
  );
}
