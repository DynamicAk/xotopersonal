import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CallScreen } from "@/components/therapy/CallScreen";
import { demoAuth } from "@/services/firebase";

export const metadata: Metadata = { title: "Session · Xoto" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!demoAuth) redirect("/therapy/pro/sessions");
  return <CallScreen id={(await params).id} side="pro" />;
}
