import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RequestFlow } from "@/components/therapy/RequestFlow";
import { getProfessional } from "@/services/professionals";
import { demoAuth } from "@/services/firebase";

export const metadata: Metadata = { title: "Request a session · Xoto" };

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!demoAuth) redirect(`/therapy/p/${encodeURIComponent(id)}`);
  const pro = await getProfessional(id);
  if (!pro) notFound();
  return (
    <main className="flex flex-1 flex-col">
      <RequestFlow pro={pro} />
    </main>
  );
}
