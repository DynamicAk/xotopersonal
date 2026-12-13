"use client";

import Link from "next/link";
import { ghost } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { getCompanion, savedChat } from "@/services/companions";

/** For pages that take someone out of a live chat: the way back, if one is waiting in this tab. */
export function ReturnToChat() {
  const client = useClient();
  const open = client ? savedChat() : null;
  const c = open && getCompanion(open.id);
  if (!c) return null;
  return (
    <div className="space-y-1 text-center">
      <Link href={`/friends/chat/${c.id}`} className={ghost}>Return to your chat with {c.name}</Link>
      <p className="text-sm text-muted-foreground">It is paused. Nothing is being charged.</p>
    </div>
  );
}
