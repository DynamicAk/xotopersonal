"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useApplication } from "@/components/apply/useApplication";
import { RequireSignIn } from "@/components/shared/RequireSignIn";
import { Loading, page, textLink } from "@/components/shared/ui";
import { getUser } from "@/services/user";

function Gate({ children }: { children: (uid: string, reapply: boolean) => React.ReactNode }) {
  const router = useRouter();
  const { view, retry } = useApplication();
  const uid = getUser()?.uid;
  const rejected = view.kind === "has" && view.profile.approval_status === "rejected";
  const has = view.kind === "has" && !rejected;
  // Someone who already has an application never sees a form: they are sent to its status. A rejected one may apply again.
  useEffect(() => { if (has) router.replace("/account/apply"); }, [has, router]);
  if (view.kind === "failed") return <div className={page}><p role="alert" className="font-bold text-destructive">{view.message}</p><button type="button" className={textLink} onClick={retry}>Try again</button></div>;
  if (view.kind === "demo") return <div className={page}><p className="rounded-2xl bg-muted p-4 text-sm">Applications need a signed-in Xoto account. This is a proof of concept and an initial MVP, so nothing can be sent.</p></div>;
  if ((view.kind !== "none" && !rejected) || !uid) return <Loading label="Checking your account" />;
  return children(uid, rejected);
}

/** Sign-in first, then a check that this account has not applied, then the form for that account. */
export function ApplyGate({ next, children }: { next: string; children: (uid: string, reapply: boolean) => React.ReactNode }) {
  return <RequireSignIn next={next}><Gate>{children}</Gate></RequireSignIn>;
}
