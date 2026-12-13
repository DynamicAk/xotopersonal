import type { Metadata } from "next";
import { ProfessionalsGate } from "@/components/shared/ProfessionalsGate";
import { TherapyDashboard } from "@/components/therapy/Account";

export const metadata: Metadata = { title: "Home · Xoto" };

export default function Page() {
  return <main className="flex flex-1 flex-col"><ProfessionalsGate><TherapyDashboard /></ProfessionalsGate></main>;
}
