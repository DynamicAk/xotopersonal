"use client";

import { Check, ChevronRight, LoaderCircle, X } from "lucide-react";
import { animate, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import * as m from "motion/react-m";
import * as React from "react";

export type SlideCommitProps = {
  /** Resting text on the track, e.g. "Slide to pay". */
  label: string;
  doneLabel: string;
  errorLabel: string;
  /** Shown while the confirm call is out. */
  busyLabel?: string;
  /**
   * The action to commit. A rejected promise (or a throw) is the failure.
   * Leave it out to rehearse: `outcome` and `latency` then stand in for it.
   */
  onConfirm?: () => Promise<unknown> | unknown;
  /** Called the moment the slide commits, before the handle lands, so the screen can lock whatever else could race it. */
  onStart?: () => void;
  /** Called `holdMs` after success, so the "Paid" moment is seen before the screen moves on. */
  onDone?: () => void;
  onError?: (reason: unknown) => void;
  trackColor?: string;
  handleColor?: string;
  successColor?: string;
  dangerColor?: string;
  /** Pixels, or any CSS width such as "100%". */
  width?: number | string;
  height?: number;
  radius?: number;
  /** 1 to 100: how fast the handle lands once it is let go past the commit point. 50 is a calm default. */
  speed?: number;
  /** Spring bounce of the handle snapping back when let go early, 0 to 1. */
  returnBounce?: number;
  /** How far the handle presses in on landing, as a fraction of the travel. */
  landingDip?: number;
  /** How long success or failure stays on screen, in ms. */
  holdMs?: number;
  /** Rehearsal only: how the simulated call ends. */
  outcome?: "resolve" | "reject";
  /** Rehearsal only: how long the simulated call takes, in ms. */
  latency?: number;
  disabled?: boolean;
  className?: string;
};

type Phase = "idle" | "busy" | "done" | "error";

const PAD = 4;
/** Past this share of the travel, letting go commits. A quick flick past half does too. */
const COMMIT_AT = 0.85;

/** Dark or light text for a hex background, so success and failure stay readable. */
function on(background: string, dark = "#15202b") {
  const hex = background.replace("#", "");
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return "#ffffff";
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = Number.parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? dark : "#ffffff";
}

/**
 * Slide to confirm. The handle follows the finger 1:1; let go past the commit
 * point and it lands, dips and runs the action; let go early and it springs
 * back. Built for payments, so it is never gesture-only: the handle is a real
 * button that commits on Enter or Space, announces its states, and stops
 * while disabled or offline. Reduced motion keeps the slide (the user makes
 * it) and drops the springs.
 */
export function SlideCommit({
  label,
  doneLabel,
  errorLabel,
  busyLabel = "Confirming…",
  onConfirm,
  onStart,
  onDone,
  onError,
  trackColor = "#15202b",
  handleColor = "#ffffff",
  successColor = "#35d6a4",
  dangerColor = "#b42318",
  width = 280,
  height = 56,
  radius = 28,
  speed = 50,
  returnBounce = 0.38,
  landingDip = 0.026,
  holdMs = 1500,
  outcome = "resolve",
  latency = 1200,
  disabled = false,
  className,
}: SlideCommitProps) {
  const reduced = useReducedMotion();
  const track = React.useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = React.useState(0);
  const [phase, setPhase] = React.useState<Phase>("idle");
  const helpId = React.useId();
  const alive = React.useRef(true);
  const timer = React.useRef(0);
  const x = useMotionValue(0);

  const size = height - PAD * 2;
  const travel = Math.max(0, trackWidth - size - PAD * 2);
  const busy = phase !== "idle";

  React.useEffect(() => {
    alive.current = true;
    const el = track.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setTrackWidth(el.clientWidth));
    watch.observe(el);
    return () => {
      alive.current = false;
      watch.disconnect();
      clearTimeout(timer.current);
    };
  }, []);

  // The fill behind the handle and the fading label both follow the handle itself.
  const fill = useTransform(x, (v) => v + size + PAD * 2);
  const hint = useTransform(x, (v) => (travel > 0 ? Math.max(0, 1 - v / (travel * 0.45)) : 1));

  const settle = (to: number, bounce = 0) =>
    animate(x, to, reduced ? { duration: 0.01 } : { type: "spring", bounce, duration: 0.5 });

  async function commit() {
    if (busy || disabled) return;
    setPhase("busy");
    onStart?.();
    // Land at the end: quick spring from the speed, then a small press-in and back.
    const stiffness = 120 + speed * 7;
    await animate(x, travel, reduced ? { duration: 0.01 } : { type: "spring", stiffness, damping: 2 * Math.sqrt(stiffness) * 0.9 });
    if (!reduced && landingDip > 0) {
      await animate(x, travel * (1 - landingDip), { duration: 0.08, ease: "easeOut" });
      await animate(x, travel, { duration: 0.14, ease: "easeOut" });
    }
    try {
      if (onConfirm) await onConfirm();
      else {
        await new Promise((resolve) => setTimeout(resolve, latency));
        if (outcome === "reject") throw new Error("Rehearsed failure");
      }
      if (!alive.current) return;
      setPhase("done");
      timer.current = window.setTimeout(() => onDone?.(), holdMs);
    } catch (reason) {
      if (!alive.current) return;
      setPhase("error");
      onError?.(reason);
      timer.current = window.setTimeout(() => {
        if (!alive.current) return;
        setPhase("idle");
        settle(0, returnBounce);
      }, holdMs);
    }
  }

  const colour = phase === "done" ? successColor : phase === "error" ? dangerColor : trackColor;
  const text = on(colour, "#15202b");
  const shown = phase === "done" ? doneLabel : phase === "error" ? errorLabel : phase === "busy" ? busyLabel : label;
  const Icon = phase === "done" ? Check : phase === "error" ? X : phase === "busy" ? LoaderCircle : ChevronRight;

  return (
    <div className={className}>
      <div
        ref={track}
        data-slot="slide-commit"
        data-phase={phase}
        style={{ width, height, borderRadius: radius, backgroundColor: colour, color: text }}
        className={`relative max-w-full touch-pan-y overflow-hidden select-none transition-colors duration-300 ${disabled ? "opacity-50" : ""}`}
      >
        {/* The part of the track the handle has covered. */}
        <m.div
          aria-hidden
          style={{ width: fill, borderRadius: radius, backgroundColor: `color-mix(in srgb, ${handleColor} 16%, transparent)` }}
          className="absolute inset-y-0 left-0"
        />
        <m.span aria-hidden style={{ opacity: phase === "idle" ? hint : 1, paddingLeft: size + PAD * 2 }} className="absolute inset-0 flex items-center justify-center pr-4 text-base font-bold">
          {shown}
        </m.span>
        <m.button
          type="button"
          aria-label={label}
          aria-describedby={helpId}
          disabled={disabled || busy}
          drag={disabled || busy ? false : "x"}
          dragConstraints={{ left: 0, right: travel }}
          dragElastic={0}
          dragMomentum={false}
          onDragEnd={(_, info) => {
            const progress = travel > 0 ? x.get() / travel : 0;
            if (progress >= COMMIT_AT || (progress > 0.5 && info.velocity.x > 700)) commit();
            else settle(0, returnBounce);
          }}
          // A mouse or finger tap must not pay; keyboard and assistive activation (detail 0) does.
          onClick={(event) => event.detail === 0 && commit()}
          style={{ x, left: PAD, top: PAD, width: size, height: size, backgroundColor: handleColor, color: on(handleColor) }}
          className="absolute flex cursor-grab items-center justify-center rounded-full shadow-[0_2px_8px_rgb(0_0_0/0.3)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:cursor-grabbing"
        >
          <Icon aria-hidden className={`size-6 ${phase === "busy" ? "motion-safe:animate-spin" : ""}`} />
        </m.button>
      </div>
      <span id={helpId} className="sr-only">Slide the handle to the end, or press Enter or Space, to confirm.</span>
      <span role={phase === "error" ? "alert" : "status"} className="sr-only">{phase === "idle" ? "" : shown}</span>
    </div>
  );
}
