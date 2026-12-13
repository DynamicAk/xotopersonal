"use client";

import { useParams } from "next/navigation";
import { ConversationRoom } from "@/components/companions/ConversationRoom";
import { RequireSignIn } from "@/components/shared/RequireSignIn";

export default function Page() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  return (
    <RequireSignIn next={`/friends/chat/conversation/${encodeURIComponent(id)}`}>
      <ConversationRoom conversationId={id} />
    </RequireSignIn>
  );
}
