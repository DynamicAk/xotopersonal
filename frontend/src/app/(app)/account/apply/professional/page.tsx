import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfessionalApply } from "@/components/apply/ProfessionalApply";
import { Loading } from "@/components/shared/ui";

export const metadata: Metadata = { title: "Apply as a professional · Xoto" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <ProfessionalApply />
    </Suspense>
  );
}
