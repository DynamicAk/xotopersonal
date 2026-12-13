import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CallScreen } from "@/components/therapy/CallScreen";
import { demoAuth } from "@/services/firebase";

export const metadata: Metadata = { title: "Session · Xoto" };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  if (!demoAuth) redirect("/therapy/sessions");
  return (
    <main className="flex flex-1 flex-col">
      <CallScreen id={(await params).id} />
    </main>
  );
}
