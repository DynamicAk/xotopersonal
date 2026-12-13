import type { Metadata } from "next";
import { ApplyHome } from "@/components/apply/ApplyHome";

export const metadata: Metadata = { title: "Apply again · Xoto" };

export default function Page() {
  return <main className="flex flex-1 flex-col"><ApplyHome again /></main>;
}
