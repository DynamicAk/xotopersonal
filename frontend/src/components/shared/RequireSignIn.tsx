"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { getUser } from "@/services/user";

/** Sends a signed-out visitor to sign in, then back to `next`. The page inside is not touched. */
export function RequireSignIn({ next, children }: { next: string; children: React.ReactNode }) {
  const router = useRouter();
  const client = useClient();
  const signedIn = client && !!getUser();
  useEffect(() => {
    if (client && !signedIn) router.replace(`/start?mode=signin&next=${encodeURIComponent(next)}`);
  }, [client, signedIn, next, router]);
  return signedIn ? children : <Loading label={client ? "Taking you to sign in" : "Loading"} />;
}
