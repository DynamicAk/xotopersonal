"use client";

import { useEffect, useState } from "react";
import { AgoraAudioCall } from "@/components/rtc/AgoraAudioCall";
import type { AgoraCredentials } from "@/services/rtc";
import { getSessionRtcCredentials } from "@/services/rtc";

export function SessionVoiceCall({
  sessionId,
  participantName,
  onLeave,
}: {
  sessionId: string;
  participantName: string;
  onLeave: () => void;
}) {
  const [credentials, setCredentials] = useState<AgoraCredentials | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getSessionRtcCredentials(sessionId).then(
      (next) => {
        if (active) setCredentials(next);
      },
      (loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load voice credentials.");
      },
    );
    return () => {
      active = false;
    };
  }, [sessionId]);

  async function renewCredentials() {
    const next = await getSessionRtcCredentials(sessionId);
    setCredentials(next);
    return next;
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 p-6">
      <h1 className="text-2xl font-semibold">Voice session with {participantName}</h1>
      {error ? (
        <div role="alert" className="space-y-3 rounded-2xl border border-destructive p-5">
          <p>{error}</p>
          <p className="text-sm text-muted-foreground">
            Voice sessions require a persisted, active audio booking. Browser-local demo sessions cannot start a production call.
          </p>
        </div>
      ) : credentials ? (
        <AgoraAudioCall credentials={credentials} renewCredentials={renewCredentials} onLeave={onLeave} />
      ) : (
        <p role="status">Checking your active voice session…</p>
      )}
    </main>
  );
}
