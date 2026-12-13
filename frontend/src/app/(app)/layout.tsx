import { ShellTransition } from "@/components/motion/PageTransition";
import { AppShell, appViewport } from "@/components/shared/AppShell";

export const viewport = appViewport;

// One shell for every app page, so the header and tab bar stay put between them.
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <ShellTransition>
      <AppShell>{children}</AppShell>
    </ShellTransition>
  );
}
