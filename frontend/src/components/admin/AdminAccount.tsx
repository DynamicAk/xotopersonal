"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cta, Loading, textLink } from "@/components/shared/ui";
import type { AuthMe } from "@/services/backend";
import { getUser, signOut } from "@/services/user";
import { useAdminApi } from "./AdminShell";

export function AdminAccount() {
  const router = useRouter();
  const api = useAdminApi();
  const [me, setMe] = useState<AuthMe | null>(null);
  const [failed, setFailed] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [stuck, setStuck] = useState(false);
  const busy = useRef(false);
  const email = getUser()?.email;

  useEffect(() => {
    let current = true;
    api.getMe().then((m) => current && setMe(m), (e) => current && setFailed(e instanceof Error ? e.message : "Something went wrong. Try again."));
    return () => { current = false; };
  }, [api, attempt]);

  async function leave() {
    if (busy.current) return;
    busy.current = true;
    setLeaving(true);
    setStuck(false);
    try {
      await signOut();
      router.push("/");
    } catch {
      setStuck(true);
      setLeaving(false);
      busy.current = false;
    }
  }

  return (
    <div className="max-w-xl space-y-5">
      <h1 className="text-2xl font-semibold">Account</h1>
      {failed ? (
        <div className="space-y-2">
          <p role="alert" className="font-bold">{failed}</p>
          <button type="button" className={textLink} onClick={() => { setFailed(""); setAttempt((n) => n + 1); }}>Try again</button>
        </div>
      ) : !me ? (
        <Loading label="Loading your account" />
      ) : (
        <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
          {email && <div className="flex flex-wrap justify-between gap-x-4 py-3"><dt className="text-muted-foreground">Email</dt><dd className="font-bold [overflow-wrap:anywhere]">{email}</dd></div>}
          <div className="flex flex-wrap justify-between gap-x-4 py-3"><dt className="text-muted-foreground">Role</dt><dd className="font-bold capitalize">{me.role}</dd></div>
          <div className="flex flex-wrap justify-between gap-x-4 py-3"><dt className="text-muted-foreground">Status</dt><dd className="font-bold capitalize">{me.account_status}</dd></div>
          <div className="flex flex-wrap justify-between gap-x-4 py-3"><dt className="text-muted-foreground">Account ID</dt><dd className="font-bold tabular-nums [overflow-wrap:anywhere]">{me.uid}</dd></div>
        </dl>
      )}
      {stuck && <p role="alert" className="text-sm font-bold text-destructive">We couldn’t sign you out. Check your connection and try again.</p>}
      <button type="button" className={`${cta} lg:w-fit lg:px-10`} disabled={leaving} onClick={leave}>{leaving ? "Signing out…" : "Sign out"}</button>
    </div>
  );
}
