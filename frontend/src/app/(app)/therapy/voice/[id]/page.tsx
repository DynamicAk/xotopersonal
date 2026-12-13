import type { Metadata } from "next";
import { LiveVoiceSession } from "@/components/therapy/LiveVoiceSession";
import { RequireSignIn } from "@/components/shared/RequireSignIn";

export const metadata: Metadata = { title: "Voice call · Xoto" };

export default async function VoiceCallPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireSignIn next={`/therapy/voice/${encodeURIComponent(id)}`}>
      <LiveVoiceSession sessionId={id} />
    </RequireSignIn>
  );
}
