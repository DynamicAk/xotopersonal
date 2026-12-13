"use client";

import { IncomingChatRequests } from "@/components/companions/IncomingChatRequests";
import { IncomingVoiceCallRequests } from "@/components/companions/IncomingVoiceCallRequests";
import { MyChats } from "@/components/companions/MyChats";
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
    <div className={`${page} lg:max-w-5xl lg:py-8 lg:*:max-w-3xl`}>
      <h1 className="display text-4xl leading-none font-extrabold tracking-[-0.02em] lg:text-6xl">Chats and calls</h1>
      <Offline online={connected} />
      <IncomingChatRequests />
      <IncomingVoiceCallRequests />
      <MyChats />
    </div>
  );
}
