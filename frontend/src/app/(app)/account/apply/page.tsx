import type { Metadata } from "next";
import { ApplyHome } from "@/components/apply/ApplyHome";

export const metadata: Metadata = { title: "Apply · Xoto" };

export default function Page() {
  return <main className="flex flex-1 flex-col"><ApplyHome /></main>;
}
