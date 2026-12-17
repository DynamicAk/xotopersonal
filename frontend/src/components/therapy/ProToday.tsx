"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loading, Offline, page, textLink } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { useOnline } from "@/hooks/useOnline";
import { ProChatWorkspace } from "@/components/therapy/ProChatWorkspace";
import { backend, type PresenceStatus } from "@/services/backend";
import { demoAuth } from "@/services/firebase";
import { observeRefresh } from "@/services/observeRefresh";
import { subscribeDirectoryPresence } from "@/services/presence";
import { getUser } from "@/services/user";
import { saveAvailability, savedAvailability } from "@/services/pro";

export function ProToday() {
  if (!useClient()) return <Loading />;
  if (demoAuth) return <Today />;
  const uid = getUser()?.uid;
  return uid ? <LiveToday key={uid} uid={uid} /> : null;
}

const failure = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

const LIVE_PRESENCE: Record<PresenceStatus, string> = { online: "Available for requests", busy: "Busy with an accepted request", away: "You’re away", offline: "Waiting for a live connection" };
type Availability = "available" | "away";

function AvailabilityButtons({ value, disabled, onChange }: {
  value?: Availability;
  disabled: boolean;
  onChange: (value: Availability) => void;
}) {
  return <div role="group" aria-label="Availability for requests" className="flex gap-1 rounded-full border border-border bg-muted p-1">
    {(["available", "away"] as const).map((option) => (
      <button key={option} type="button" aria-pressed={value === option} disabled={disabled}
        className="min-h-11 rounded-full px-4 text-sm font-bold text-muted-foreground hover:bg-card aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-60"
        onClick={() => onChange(option)}>
        {option === "available" ? "Present" : "Away"}
      </button>
    ))}
  </div>;
}

function LiveToday({ uid }: { uid: string }) {
  const connected = useOnline();
  const [availability, setAvailability] = useState<Availability>();
  const [presence, setPresence] = useState<PresenceStatus>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [presenceError, setPresenceError] = useState("");

  useEffect(() => {
    if (!connected || saving) return;
    let active = true;
    let live = false;
    const observer = observeRefresh(async () => {
      if (live) return;
      const result = await backend.getPresence(uid);
      if (active && !live) {
        setPresence(result.status);
        setAvailability(result.availability_status);
        setPresenceError("");
      }
    }, (problem) => {
      if (!live) setPresenceError(failure(problem));
    });
    const stop = subscribeDirectoryPresence(uid, (status, available) => {
      live = status !== "unknown";
      if (status !== "unknown") {
        setPresence(status);
        if (available !== undefined) setAvailability(available ? "available" : "away");
        setPresenceError("");
      } else {
        observer.refresh();
      }
    });
    observer.refresh();
    window.addEventListener("focus", observer.refresh);
    return () => {
      active = false;
      stop();
      observer.stop();
      window.removeEventListener("focus", observer.refresh);
    };
  }, [connected, saving, uid]);

  async function changeAvailability(next: Availability) {
    if (next === availability || saving || !connected) return;
    setSaving(true);
    setError("");
    try {
      await backend.setAvailability(next);
      setAvailability(next);
    } catch (problem) {
      setError(failure(problem));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-fill className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-3 px-4 py-3 max-md:overflow-y-auto md:overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-2.5">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="text-xl font-semibold">Today</h1>
          <p role="status" className="text-sm font-bold">
            {!connected ? "You’re offline" : presence ? LIVE_PRESENCE[presence] : presenceError ? "Availability unavailable" : "Checking availability…"}
          </p>
          <p className="text-xs text-muted-foreground">Instant requests expire after 120 seconds.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link className={textLink} href="/therapy/pro/sessions">See all sessions</Link>
          <AvailabilityButtons value={availability} disabled={saving || !connected} onChange={(next) => void changeAvailability(next)} />
        </div>
      </div>
      <Offline online={connected} />
      {(error || presenceError) && <p role="alert" className="shrink-0 text-sm font-bold text-destructive">{error || presenceError}</p>}
      <ProChatWorkspace />
    </div>
  );
}

function Today() {
  const connected = useOnline();
  const [available, setAvailable] = useState(savedAvailability);
  const [problem, setProblem] = useState("");

  function changeAvailability(value: Availability) {
    const next = value === "available";
    setProblem("");
    try {
      saveAvailability(next);
      setAvailable(next);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not update your availability.");
    }
  }

  return (
    <main className={`${page} lg:max-w-5xl lg:py-8`}>
      <header>
        <h1 className="text-2xl font-semibold">Your requests</h1>
        <p className="text-muted-foreground">Manage real chat, audio, and video requests from members.</p>
      </header>
      <Offline online={connected} />
      <section className="flex min-h-18 flex-wrap items-center justify-between gap-4 rounded-2xl border p-4">
        <div>
          <p className="font-bold">{!connected ? "You’re offline" : available ? "You’re available" : "You’re away"}</p>
          <p className="text-sm text-muted-foreground">
            {!connected ? "Reconnect to receive requests." : "Availability is managed by your approved profile."}
          </p>
        </div>
        <AvailabilityButtons value={available ? "available" : "away"} disabled={!connected} onChange={changeAvailability} />
      </section>
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
    </main>
  );
}
