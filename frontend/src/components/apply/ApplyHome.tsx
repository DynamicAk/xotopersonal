"use client";

import { BadgeCheck, ChevronRight, MessageCircle } from "lucide-react";
import Link from "next/link";
import { ApplicationStatus } from "@/components/apply/ApplicationStatus";
import { useApplication } from "@/components/apply/useApplication";
import { RequireSignIn } from "@/components/shared/RequireSignIn";
import { Loading, Offline, page, textLink } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";

const card = "ring-inside group flex min-h-16 items-center gap-4 rounded-2xl border border-input bg-background p-4 transition-[scale] duration-150 hover:border-pop-ink active:scale-[0.99] has-focus-visible:outline-2";

function Role({ href, icon: Icon, title, text, note }: { href: string; icon: typeof BadgeCheck; title: string; text: string; note: string }) {
  return (
    <Link href={href} className={card}>
      <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-pop-sun text-pop-ink"><Icon className="size-6" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg leading-snug font-bold">{title}</span>
        <span className="mt-1 block text-[0.9375rem] text-muted-foreground">{text}</span>
        <span className="mt-1 block text-sm font-bold">{note}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

function Body({ again }: { again: boolean }) {
  const { view, check, retry } = useApplication();
  const online = useOnline();
  if (view.kind === "loading") return <Loading label="Checking your account" />;
  if (view.kind === "demo") return <div className={page}><h1 className="text-2xl font-semibold">Apply to work on Xoto</h1><p className="rounded-2xl bg-muted p-4 text-sm">Applications need a signed-in Xoto account. This is a proof of concept and an initial MVP, so nothing can be sent.</p></div>;
  if (view.kind === "failed") {
    return (
      <div className={page}>
        <p role="alert" className="font-bold text-destructive">{view.message}</p>
        <button type="button" className={textLink} onClick={retry}>Try again</button>
      </div>
    );
  }
  // A rejected applicant who chose to apply again sees the chooser, not the status they came from.
  if (view.kind === "has" && !(again && view.profile.approval_status === "rejected")) {
    return (
      <div className={`${page} lg:max-w-2xl lg:py-10`}>
        <h1 className="text-2xl font-semibold">Your application</h1>
        <Offline online={online} />
        <ApplicationStatus profile={view.profile} door={view.door} onCheck={check} />
      </div>
    );
  }
  return (
    <div className={`${page} lg:max-w-3xl lg:py-10`}>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold lg:text-3xl">Apply to work on Xoto</h1>
        <p className="text-muted-foreground">Use the account you already have. You keep it as a member. You can apply for one role at a time.</p>
      </div>
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
        <Role href="/account/apply/professional" icon={BadgeCheck} title="Registered professional" text="Counsellors, psychologists and psychiatrists. Voice and video sessions." note="Six short screens. Have your registration certificate ready." />
        <Role href="/account/apply/companion" icon={MessageCircle} title="Companion" text="Friendly, non-clinical chat. Not therapy. No qualifications needed." note="Six short screens. Your real name is never shown." />
      </div>
      <Link href="/account" className={textLink}>Back to your account</Link>
    </div>
  );
}

export function ApplyHome({ again = false }: { again?: boolean }) {
  return <RequireSignIn next={again ? "/account/apply/again" : "/account/apply"}><Body again={again} /></RequireSignIn>;
}
