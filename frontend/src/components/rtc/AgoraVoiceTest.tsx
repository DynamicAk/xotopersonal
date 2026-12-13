"use client";

import { useState } from "react";
import { AgoraAudioCall } from "./AgoraAudioCall";
import type { AgoraCallCredentials } from "@/services/rtc";

function validChannel(value: string): boolean {
  return new TextEncoder().encode(value).length > 0 && new TextEncoder().encode(value).length < 64;
}

export function AgoraVoiceTest() {
  const [appId, setAppId] = useState("");
  const [channelName, setChannelName] = useState("");
  const [uid, setUid] = useState("");
  const [token, setToken] = useState("");
  const [credentials, setCredentials] = useState<AgoraCallCredentials | null>(null);
  const [error, setError] = useState<string | null>(null);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numericUid = Number(uid);
    if (!/^[\da-f]{32}$/i.test(appId)) {
      setError("Enter the 32-character Agora App ID.");
      return;
    }
    if (!validChannel(channelName)) {
      setError("The channel name must contain 1–63 UTF-8 bytes.");
      return;
    }
    if (!Number.isInteger(numericUid) || numericUid < 1 || numericUid > 0xffffffff) {
      setError("Enter the numeric UID used to generate this Console temporary token.");
      return;
    }
    if (!token.trim()) {
      setError("Enter the Console temporary token generated for this channel and UID.");
      return;
    }
    setError(null);
    setCredentials({
      appId,
      channelName,
      uid: numericUid,
      token: token.trim(),
      expiresAt: "",
    });
  }

  function leave() {
    setCredentials(null);
    setToken("");
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6">
      <div>
        <h1 className="text-3xl font-semibold">Agora voice verification</h1>
        <p className="mt-2 text-muted-foreground">
          Development-only. Use an Agora Console temporary token. Credentials stay in this page’s memory and are not sent to Xoto or saved.
        </p>
      </div>
      {credentials ? (
        <AgoraAudioCall credentials={credentials} onLeave={leave} />
      ) : (
        <form className="space-y-4 rounded-3xl border bg-card p-6" onSubmit={submit}>
          <label className="block space-y-1">
            <span className="font-medium">Agora App ID</span>
            <input className="w-full rounded-xl border bg-background p-3" autoComplete="off" value={appId} onChange={(event) => setAppId(event.target.value.trim())} required />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Channel name</span>
            <input className="w-full rounded-xl border bg-background p-3" autoComplete="off" value={channelName} onChange={(event) => setChannelName(event.target.value)} required />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Numeric UID</span>
            <input className="w-full rounded-xl border bg-background p-3" inputMode="numeric" autoComplete="off" value={uid} onChange={(event) => setUid(event.target.value)} required />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Temporary token</span>
            <textarea className="min-h-28 w-full rounded-xl border bg-background p-3" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} required />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <p className="text-sm text-muted-foreground">
            Open Agora Console → Manage credentials → Generate Temp Token. Generate one token per participant, using the same channel and a different UID for each browser. Do not paste the App Certificate here.
          </p>
          <button type="submit" className="rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground">Continue</button>
        </form>
      )}
    </main>
  );
}
