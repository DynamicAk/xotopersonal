"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import { useEffect } from "react";
import { watchEyes } from "@/lib/eyes";

// Loaded after the page is up, so motion costs nothing on first paint.
const features = () => import("./features").then((m) => m.default);

export function MotionProvider({ children }: { children: React.ReactNode }) {
  useEffect(watchEyes, []);
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
