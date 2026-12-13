import type { Metadata } from "next";
import { CompanionProfile } from "@/components/companions/CompanionProfile";
import { CompanionOnly } from "@/components/shared/RoleGate";
import "@/app/companions.css";

export const metadata: Metadata = { title: "Your profile · Xoto" };

export default function Page() {
  return (
    <main data-room data-desk className="room-flat flex flex-1 flex-col">
      <CompanionOnly><CompanionProfile /></CompanionOnly>
    </main>
  );
}
