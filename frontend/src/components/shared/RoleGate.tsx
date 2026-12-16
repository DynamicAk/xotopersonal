"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { cta, Loading, page, textLink } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { AccountStatus } from "@/components/shared/AccountStatus";
import type { Door } from "@/services/backend";
import { blockedFor, demoDoor, homeFor } from "@/services/door";
import { getApplication } from "@/services/onboarding";
import { demoAuth } from "@/services/firebase";
import { authError, getUser } from "@/services/user";

/** Which kind of account this browser is signed in as; null until the browser is known. Signed out counts as a member. */
export function useDoor(): Door | null {
  const client = useClient();
  if (!client) return null;
  const user = getUser();
  return user ? (demoAuth ? demoDoor(user.role, !!getApplication()) : user.door ?? "member") : "member";
}

const SIGNED_AS: Record<Door, string> = { member: "a member", companion: "a companion", therapist: "a professional", admin: "an admin" };
const HOME: Record<Door, string> = { member: "Go to your home", companion: "Go to your companion profile", therapist: "Go to your workspace", admin: "Go to the admin dashboard" };

/** Says why, and offers the right place, instead of moving someone without a word. */
function WrongDoor({ door, title, apply = false, children }: { door: Door; title: string; apply?: boolean; children: string }) {
  return (
    <div className={page}>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground">You’re signed in as {SIGNED_AS[door]}. {children}</p>
      <Link className={cta} href={homeFor(door, null)}>{HOME[door]}</Link>
      {apply && <Link className={textLink} href="/account/apply">Apply to work on Xoto</Link>}
      <Link className={textLink} href="/account">Sign out or switch account</Link>
    </div>
  );
}

/** Keeps companions and professionals off the pages made for members. The page renders as usual until we know. */
export function MemberOnly({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const door = useDoor();
  const error = authError();
  const setupRequired = door === "member" && getUser()?.profileSetupRequired && path !== "/profile/setup" && path !== "/support";
  useEffect(() => {
    if (!setupRequired) return;
    const query = /^\/account\/apply(?:\/|$)/.test(path) ? `?next=${encodeURIComponent(path)}` : "";
    router.replace(`/profile/setup${query}`);
  }, [path, router, setupRequired]);
  if (error) return <AccountStatus message={error} />;
  if (setupRequired) return <Loading label="Opening profile setup" />;
  if (!door || !blockedFor(path, door)) return children;
  return (
    <main className="flex flex-1 flex-col">
      <WrongDoor door={door} title="This page is for members">To browse or book, switch to a member account.</WrongDoor>
    </main>
  );
}

/** Pages for one kind of account. Signed out goes to its sign-in and comes back. */
function Gate({ want, title, why, children }: { want: Door; title: string; why: string; children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const door = useDoor();
  const signedOut = door !== null && !getUser();
  useEffect(() => {
    if (signedOut) router.replace(`/start?mode=signin&next=${encodeURIComponent(path + window.location.search)}`);
  }, [signedOut, path, router]);
  if (!door || signedOut) return <Loading label={signedOut ? "Taking you to sign in" : "Loading"} />;
  if (door !== want) return <WrongDoor door={door} title={title} apply={door === "member" && !demoAuth}>{why}</WrongDoor>;
  return children;
}

/** The professional workspace. */
export function ProOnly({ children }: { children: React.ReactNode }) {
  return <Gate want="therapist" title={demoAuth ? "This is for professionals on the team" : "This is for approved professionals"} why={demoAuth ? "Xoto adds its professionals itself." : "Apply from your account. It opens once you’re approved."}>{children}</Gate>;
}

export function CompanionOnly({ children }: { children: React.ReactNode }) {
  return <Gate want="companion" title="This is for companions" why={demoAuth ? "To offer chats, sign out and choose Companion." : "To offer chats, apply to be a companion from your account."}>{children}</Gate>;
}
