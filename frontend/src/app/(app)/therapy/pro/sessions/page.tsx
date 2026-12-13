import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/shared/ui";
import { ProSessions } from "@/components/therapy/ProSessions";

export const metadata: Metadata = { title: "Your sessions · Xoto" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <ProSessions />
    </Suspense>
  );
}
