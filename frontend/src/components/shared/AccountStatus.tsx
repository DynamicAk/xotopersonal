"use client";

import { useState } from "react";
import { cta, page, textLink } from "@/components/shared/ui";
import { retryAccount, signOut } from "@/services/user";

export function AccountStatus({ message }: { message: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={page}>
      <p role="alert" className="text-sm font-bold text-destructive">{error || message}</p>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" className={cta} disabled={busy} onClick={() => void run(retryAccount)}>Try again</button>
        <button type="button" className={textLink} disabled={busy} onClick={() => void run(signOut)}>Sign out</button>
      </div>
    </section>
  );
}
