import type { Metadata } from "next";
import { DeskChats } from "@/components/companions/DeskChats";
import { CompanionOnly } from "@/components/shared/RoleGate";
import "@/app/companions.css";

export const metadata: Metadata = { title: "Chats · Xoto" };

export default function Page() {
  return (
    <main data-room data-desk className="room-flat flex min-h-0 flex-1 flex-col">
      <CompanionOnly><DeskChats /></CompanionOnly>
    </main>
  );
}
