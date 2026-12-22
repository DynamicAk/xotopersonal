import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/shared/ui";
import { ScheduledDashboard } from "@/components/therapy/ScheduledDashboard";
import { ProSessions } from "@/components/therapy/ProSessions";

export const metadata: Metadata = { title: "Your sessions · Xoto" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <ScheduledDashboard professional />
      <ProSessions />
    </Suspense>
  );
}
