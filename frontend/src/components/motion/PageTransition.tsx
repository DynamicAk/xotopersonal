"use client";

import { usePathname } from "next/navigation";
import { ViewTransition } from "react";

// Tab switches don't transition: the header and tab bar can't be tapped while one runs.
const BY_TYPE = { tab: "none", "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page" };

/**
 * Animates a whole shell in or out (landing page to app and back). React only fires this when
 * nothing but components sits between it and the part of the tree being swapped.
 */
export function ShellTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter={BY_TYPE} exit={BY_TYPE} update="none" default="none">
      <div className="flex flex-1 flex-col">{children}</div>
    </ViewTransition>
  );
}

/** Animates one route into the next inside a shell that stays mounted. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return <ShellTransition key={usePathname()}>{children}</ShellTransition>;
}
