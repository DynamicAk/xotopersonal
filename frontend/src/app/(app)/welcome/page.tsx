import type { Metadata } from "next";
import { Welcome } from "@/components/shared/Welcome";

export const metadata: Metadata = { title: "Welcome · Xoto" };

export default function Page() {
  return <main className="flex flex-1 flex-col"><Welcome /></main>;
}
