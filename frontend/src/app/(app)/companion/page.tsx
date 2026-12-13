import type { Metadata } from "next";
import { CompanionHome } from "@/components/shared/CompanionHome";
import "@/app/companions.css";

export const metadata: Metadata = { title: "Your profile · Xoto" };

export default function Page() {
  return <main data-room data-desk className="room-flat flex flex-1 flex-col"><CompanionHome /></main>;
}
