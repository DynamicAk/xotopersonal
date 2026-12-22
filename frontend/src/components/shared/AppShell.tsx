import type { Viewport } from "next";
import { fonts } from "@/app/fonts";
import { DeskDock } from "@/components/companions/DeskDock";
import { PageTransition } from "@/components/motion/PageTransition";
import { CrisisLink } from "@/components/shared/CrisisLink";
import { MemberOnly } from "@/components/shared/RoleGate";
import { BottomStack, HomeLink, SiteNav, TabBar } from "@/components/shared/TabBar";
import { Wordmark } from "@/components/shared/Wordmark";
import { ScheduledReminders } from "@/components/therapy/ScheduledReminders";
import { RequestDock } from "@/components/therapy/RequestDock";
import "@/app/therapy.css";

export const appViewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#ffffff",
};

const link = "flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap text-sm font-bold text-muted-foreground underline-offset-4 hover:underline aria-[current]:text-primary aria-[current]:underline";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div data-world="therapy" className={`${fonts} flex min-h-dvh flex-1 flex-col`}>
      <header style={{ viewTransitionName: "site-header" }} className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 min-[360px]:gap-3 min-[360px]:px-4 pt-[max(0.25rem,env(safe-area-inset-top))] pb-1 lg:px-10 lg:py-2">
        <HomeLink><Wordmark /></HomeLink>
        <SiteNav><CrisisLink className={link} /></SiteNav>
      </header>
      <PageTransition><MemberOnly>{children}</MemberOnly></PageTransition>
      {/* One sticky stack: a waiting request sits on the tabs and never covers them. */}
      <BottomStack>
        <ScheduledReminders />
        <RequestDock />
        <DeskDock />
        <TabBar />
      </BottomStack>
    </div>
  );
}
