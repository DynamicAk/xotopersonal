"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loading, Offline, page, Switch, textLink } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { useOnline } from "@/hooks/useOnline";
import { IncomingChatRequests } from "@/components/companions/IncomingChatRequests";
import { ProChatWorkspace } from "@/components/therapy/ProChatWorkspace";
import { backend, type PresenceStatus } from "@/services/backend";
import { demoAuth } from "@/services/firebase";
import { getUser } from "@/services/user";
import { saveAvailability, savedAvailability } from "@/services/pro";

export function ProToday() {
  if (!useClient()) return <Loading />;
  if (demoAuth) return <Today />;
  const uid = getUser()?.uid;
  return uid ? <LiveToday key={uid} uid={uid} /> : null;
}

const failure = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

const LIVE_PRESENCE: Record<PresenceStatus, string> = { online: "You’re online", busy: "Busy with an accepted request", away: "You’re away", offline: "Waiting for a Firebase connection" };

function LiveToday({ uid }: { uid: string }) {
  const connected = useOnline();
  const [availability, setAvailability] = useState<"available" | "away">();
  const [presence, setPresence] = useState<PresenceStatus>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [presenceError, setPresenceError] = useState("");

  useEffect(() => {
    let active = true;
    backend.getMyProfile().then((profile) => { if (active && profile) setAvailability(profile.availability_status); },
      (problem) => { if (active) setError(failure(problem)); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!connected) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await backend.getPresence(uid);
        if (active) { setPresence(result.status); setPresenceError(""); }
      } catch (problem) {
        if (active) { setPresence(undefined); setPresenceError(failure(problem)); }
      } finally {
        if (active) timer = setTimeout(() => { void load(); }, 5000);
      }
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [availability, connected, uid]);

  async function toggle() {
    const next = availability === "available" ? "away" : "available";
    setSaving(true);
    setError("");
    try {
      await backend.setAvailability(next);
      setPresence(undefined);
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
          <p className="text-sm font-bold">
            {!connected ? "You’re offline" : presence ? LIVE_PRESENCE[presence] : presenceError ? "Availability unavailable" : "Checking availability…"}
          </p>
          <p className="text-xs text-muted-foreground">Instant requests expire after 120 seconds.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link className={textLink} href="/therapy/pro/sessions">See all sessions</Link>
          <Switch checked={availability === "available"} label="Online for requests" disabled={!availability || saving || !connected} onChange={() => void toggle()} />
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
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (demoAuth) return;
    let active = true;
    void backend.getMyProfile().then(
      (profile) => {
        if (active && profile) setAvailable(profile.availability_status === "available");
      },
      (error: unknown) => {
        if (active) setProblem(error instanceof Error ? error.message : "Could not load your availability.");
      },
    );
    return () => {
      active = false;
    };
  }, []);

  async function toggleAvailability() {
    const next = !available;
    setSaving(true);
    setProblem("");
    try {
      if (demoAuth) saveAvailability(next);
      else await backend.setAvailability(next ? "available" : "away");
      setAvailable(next);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not update your availability.");
    } finally {
      setSaving(false);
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
        <Switch
          checked={available}
          label="Available for requests"
          disabled={saving || !connected}
          onChange={() => void toggleAvailability()}
        />
      </section>
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      {!demoAuth && <IncomingChatRequests />}
    </main>
  );
}
