import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Loading } from "@/components/shared/ui";

export const metadata: Metadata = { title: "Admin · Xoto" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <main className="flex flex-1 flex-col"><Suspense fallback={<Loading />}><AdminShell>{children}</AdminShell></Suspense></main>;
}
