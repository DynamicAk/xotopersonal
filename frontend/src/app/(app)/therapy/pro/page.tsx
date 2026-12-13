import type { Metadata } from "next";
import { ProToday } from "@/components/therapy/ProToday";

export const metadata: Metadata = { title: "Today · Xoto" };

export default function Page() {
  return <ProToday />;
}
