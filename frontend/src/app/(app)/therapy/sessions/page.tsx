import type { Metadata } from "next";
import { SessionList } from "@/components/therapy/Account";

export const metadata: Metadata = { title: "Sessions · Xoto" };

export default function Page() {
  return <main className="flex flex-1 flex-col"><SessionList /></main>;
}
