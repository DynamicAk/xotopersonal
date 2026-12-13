"use client";

import Link from "next/link";
import { useClient } from "@/hooks/useClient";
import { getUser } from "@/services/user";

const pill = "flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-bold whitespace-nowrap text-primary-foreground hover:bg-primary/90";

/** Signed-out links first, so the server and the first browser render agree. Signed-in people get a way in, not a sign-in. */
export function LandingAuth({ linkClass }: { linkClass: string }) {
  const signedIn = useClient() && !!getUser();
  return signedIn ? (
    <>
      <Link href="/account" className={`${linkClass} max-lg:hidden`}>Account</Link>
      {/* Sign-in sends each kind of account to its own home. */}
      <Link href="/start?mode=signin" className={pill}>Continue</Link>
    </>
  ) : (
    // One button: the phone-number page signs in or signs up, so no "what brings you here" question first.
    <Link href="/start?mode=signin" className={pill}>Get started</Link>
  );
}
