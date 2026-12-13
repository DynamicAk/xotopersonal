"use client";

import { ChevronLeft } from "lucide-react";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CrisisLink } from "@/components/shared/CrisisLink";
import { Wordmark } from "@/components/shared/Wordmark";

interface Props {
  screen: string; // changes when the step changes
  order: number; // position, to know which way we are travelling
  title: string;
  guide?: string;
  progress?: { at: number; of: number };
  onBack?: () => void;
  footer?: React.ReactNode;
  aside?: React.ReactNode; // present on /start; absent inside the app shell
  children: React.ReactNode;
}

const slide = {
  enter: (d: number) => ({ opacity: 0, x: 24 * d }),
  center: { opacity: 1, x: 0, transition: { delay: 0.06, duration: 0.18, ease: [0.23, 1, 0.32, 1] as const } },
  exit: (d: number) => ({ opacity: 0, x: -24 * d, transition: { duration: 0.08 } }),
};

/** One decision per screen: back and progress on top, the step, then the action. */
export function Frame({ screen, order, title, guide, progress, onBack, footer, aside, children }: Props) {
  const reduce = useReducedMotion();
  const [at, setAt] = useState({ order, direction: 1 });
  if (at.order !== order) setAt({ order, direction: order > at.order ? 1 : -1 });
  const direction = reduce ? 0 : at.direction;

  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(screen);
  useEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [screen]);

  const body = (
    <div className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col px-5 lg:flex-none lg:px-0">
      <div className="flex min-h-14 items-center gap-3">
        {onBack ? (
          <button type="button" onClick={onBack} aria-label="Back" className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-muted"><ChevronLeft aria-hidden className="size-6" /></button>
        ) : aside ? (
          <Link href="/" aria-label="Xoto home" className="flex min-h-11 items-center text-3xl lg:invisible"><Wordmark /></Link>
        ) : null}
        <div className="flex-1">
          {progress && (
            <div role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={progress.of} aria-valuenow={progress.at} aria-valuetext={`Step ${progress.at} of ${progress.of}`} className="flex gap-1.5">
              {Array.from({ length: progress.of }, (_, i) => (
                <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
                  <span className={`block h-full origin-left rounded-full bg-primary transition-transform duration-200 ease-out motion-reduce:transition-none ${i < progress.at ? "scale-x-100" : "scale-x-0"}`} />
                </span>
              ))}
            </div>
          )}
        </div>
        {aside && <CrisisLink className="flex min-h-11 shrink-0 items-center text-sm font-bold text-muted-foreground underline underline-offset-4" />}
      </div>
      <div className="relative flex flex-1 flex-col overflow-x-clip lg:flex-none">
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <m.div key={screen} custom={direction} variants={slide} initial="enter" animate="center" exit="exit" className="w-full space-y-5 px-0.5 pt-4 pb-6">
            <div className="space-y-2">
              <h1 ref={heading} tabIndex={-1} className="text-3xl leading-tight font-semibold tracking-tight text-balance outline-none focus-visible:outline-none! lg:text-4xl">{title}</h1>
              {guide && <p className="text-muted-foreground">{guide}</p>}
            </div>
            {children}
          </m.div>
        </AnimatePresence>
      </div>
      {footer && <div className="sticky bottom-0 z-10 -mx-5 flex flex-col gap-2 border-t border-border bg-background lg:flex-col-reverse px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:mx-0 lg:border-0 lg:px-0 lg:pb-6">{footer}</div>}
    </div>
  );

  if (!aside) return <main className="flex flex-1 flex-col lg:pt-6">{body}</main>;
  return (
    <div className="flex flex-1 flex-col lg:grid lg:min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,38rem)]">
      {aside}
      <main className="flex flex-1 flex-col pt-[env(safe-area-inset-top)] lg:px-12 lg:pt-[12dvh] lg:pb-8">{body}</main>
    </div>
  );
}
