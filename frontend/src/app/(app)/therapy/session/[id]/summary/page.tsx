import type { Metadata } from "next";
import { Summary } from "@/components/therapy/Summary";

export const metadata: Metadata = { title: "Summary · Xoto" };

export default async function SummaryPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="flex flex-1 flex-col">
      <Summary id={(await params).id} />
    </main>
  );
}
