import type { Metadata } from "next";
import { ProfessionalsGate } from "@/components/shared/ProfessionalsGate";
import { FindList } from "@/components/therapy/FindList";
import { RequireSignIn } from "@/components/shared/RequireSignIn";
import { demoAuth } from "@/services/firebase";

export const metadata: Metadata = { title: "Professionals · Xoto" };

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ concern?: string | string[] }> }) {
  const { concern } = await searchParams;
  const next = typeof concern === "string" ? `/people?${new URLSearchParams({ concern })}` : "/people";
  return (
    <main className="flex flex-1 flex-col">
      <ProfessionalsGate>
        {demoAuth ? <FindList /> : <RequireSignIn next={next}><FindList /></RequireSignIn>}
      </ProfessionalsGate>
    </main>
  );
}
