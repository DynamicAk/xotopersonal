import type { Metadata } from "next";
import { ChatRequest } from "@/components/companions/ChatRequest";
import { RequireSignIn } from "@/components/shared/RequireSignIn";

export const metadata: Metadata = { title: "Chat · Xoto" };

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireSignIn next={`/friends/chat/${encodeURIComponent(id)}`}>
      <ChatRequest professionalId={id} />
    </RequireSignIn>
  );
}
