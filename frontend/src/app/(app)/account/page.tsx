import type { Metadata } from "next";
import { AccountHome } from "@/components/shared/AccountHome";

export const metadata: Metadata = { title: "Account · Xoto" };

export default function Page() {
  return <main className="flex flex-1 flex-col"><AccountHome /></main>;
}
