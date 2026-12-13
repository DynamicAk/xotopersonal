import type { Metadata } from "next";
import { Suspense } from "react";
import { Flow } from "@/components/onboarding/Flow";
import { Loading } from "@/components/shared/ui";

export const metadata: Metadata = { title: "Help me choose · Xoto" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Flow fixed="match" />
    </Suspense>
  );
}
