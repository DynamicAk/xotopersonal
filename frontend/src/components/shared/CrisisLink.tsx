"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Quiet by choice: the helpline number lives on /support, one tap from here.
/** `replace` for a link opened from an overlay that took a history step, so Back doesn't land on that step. */
export function CrisisLink({ className, replace }: { className?: string; replace?: boolean }) {
  // Looking up a number must not drop a call that is running.
  const path = usePathname();
  const inCall = /\/(session|voice)\/[^/]+$/.test(path ?? "");
  return (
    <Link href="/support" replace={replace} target={inCall ? "_blank" : undefined} aria-current={path === "/support" ? "page" : undefined} className={className}>
      Urgent help
      {inCall && <span className="sr-only"> (opens in a new tab)</span>}
    </Link>
  );
}
