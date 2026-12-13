"use client";

import Link from "next/link";
import { chooseWant } from "@/services/onboarding";

/**
 * A link that remembers which world was chosen, but only when it is clicked. Merely opening a page says nothing about
 * what someone wants, so pages never record it themselves.
 */
export function WorldLink({ world, onClick, ...props }: React.ComponentProps<typeof Link> & { world: "companion" | "professional" }) {
  return <Link {...props} onClick={(e) => { chooseWant(world); onClick?.(e); }} />;
}
