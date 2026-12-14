import type { Metadata } from "next";
import { RequireSignIn } from "@/components/shared/RequireSignIn";
import { SessionEnded } from "@/components/therapy/SessionEnded";

export const metadata: Metadata = { title: "Session ended · Xoto" };

export default async function SessionEndedPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireSignIn next={`/therapy/voice/${encodeURIComponent(id)}/ended`}>
      <SessionEnded sessionId={id} />
    </RequireSignIn>
  );
}
