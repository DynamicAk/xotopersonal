"use client";

import { useCallback, useEffect, useState } from "react";
import { useClient } from "@/hooks/useClient";
import { ApiError, backend, type Door, type ProfessionalProfile } from "@/services/backend";
import { whereTo } from "@/services/door";
import { getUser } from "@/services/user";

export type ApplicationView =
  | { kind: "loading" }
  | { kind: "demo" }
  | { kind: "failed"; message: string }
  | { kind: "none" }
  | { kind: "has"; profile: ProfessionalProfile; door: Door };

const failure = (e: unknown): ApplicationView => ({ kind: "failed", message: e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong. Try again." });

/** What the backend holds for this account: no application, or the one it has, with the home it belongs to. Nothing is read from this browser. */
async function load(): Promise<ApplicationView> {
  if (!(await backend.hasToken())) return { kind: "demo" };
  const profile = await backend.getMyProfile();
  if (!profile) return { kind: "none" };
  // Only an approved account can have moved; the backend decides where it belongs.
  return { kind: "has", profile, door: profile.approval_status === "approved" ? await whereTo() : "member" };
}

export function useApplication() {
  const client = useClient();
  const signedIn = client && !!getUser();
  const [view, setView] = useState<ApplicationView>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    load().then((v) => live && setView(v), (e) => live && setView(failure(e)));
    return () => { live = false; };
  }, [signedIn, attempt]);

  /** Read again without blanking the screen. Throws, so the caller can say what went wrong next to its button. */
  const check = useCallback(async () => setView(await load()), []);
  const retry = useCallback(() => { setView({ kind: "loading" }); setAttempt((n) => n + 1); }, []);
  return { view, check, retry };
}
