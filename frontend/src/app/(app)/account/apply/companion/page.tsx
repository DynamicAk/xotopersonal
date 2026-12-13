import type { Metadata } from "next";
import { Suspense } from "react";
import { CompanionApply } from "@/components/apply/CompanionApply";
import { Loading } from "@/components/shared/ui";

export const metadata: Metadata = { title: "Apply as a companion · Xoto" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <CompanionApply />
    </Suspense>
  );
}
