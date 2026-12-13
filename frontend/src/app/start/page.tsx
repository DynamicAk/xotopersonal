import type { Metadata } from "next";
import { Suspense } from "react";
import { fonts } from "@/app/fonts";
import { ShellTransition } from "@/components/motion/PageTransition";
import { Flow } from "@/components/onboarding/Flow";
import { appViewport } from "@/components/shared/AppShell";
import { Loading } from "@/components/shared/ui";
import "../therapy.css";

export const metadata: Metadata = { title: "Get started · Xoto" };
export const viewport = appViewport;

export default function Page() {
  return (
    <ShellTransition>
      <div data-world="therapy" className={`${fonts} flex min-h-dvh flex-1 flex-col`}>
        <Suspense fallback={<Loading />}>
          <Flow />
        </Suspense>
      </div>
    </ShellTransition>
  );
}
