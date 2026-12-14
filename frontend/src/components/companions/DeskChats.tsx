"use client";

import { ProChatWorkspace } from "@/components/therapy/ProChatWorkspace";
import { Empty, Loading, Offline, page } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { useOnline } from "@/hooks/useOnline";
import { deskMode } from "@/services/desk";

export function DeskChats() {
  const client = useClient();
  const connected = useOnline();
  if (!client) return <Loading />;
  if (deskMode() !== "account") {
    return (
      <div className={page}>
        <Empty title="Chat requests aren’t available yet">
          <p className="text-sm">An approved companion profile is required to receive real chat and call requests.</p>
        </Empty>
      </div>
    );
  }
  return (
    <div data-fill className="[--muted:#eaf3ff] mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-3 px-4 py-3 max-md:overflow-y-auto md:overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-baseline gap-x-4 gap-y-1 rounded-2xl border border-border bg-card px-4 py-2.5">
        <h1 className="text-xl font-semibold">Chats and calls</h1>
        <p className="text-xs text-muted-foreground max-md:hidden">Accept a request and the chat opens beside the list.</p>
      </div>
      <Offline online={connected} />
      <ProChatWorkspace />
    </div>
  );
}
