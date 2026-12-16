"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ApplicationStatus } from "@/components/apply/ApplicationStatus";
import { useApplication } from "@/components/apply/useApplication";
import { RequireSignIn } from "@/components/shared/RequireSignIn";
import { Loading, Offline, page, textLink } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";

// Two doors, tinted as on Home: sky for professionals, sun for companions. The segments are the onboarding progress, first one lit.
const card = "ring-inside group flex flex-col gap-5 rounded-3xl p-6 transition-[translate,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] has-focus-visible:outline-2 motion-reduce:transition-none lg:p-8";

function Role({ href, title, text, note, tint }: { href: string; title: string; text: string; note: string; tint: string }) {
  return (
    <Link href={href} className={`${card} ${tint}`}>
      <span className="flex items-start justify-between gap-4">
        <span className="display text-2xl leading-tight font-extrabold lg:text-3xl">{title}</span>
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-pop-ink text-white"><ArrowRight className="size-5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" /></span>
      </span>
      <span className="block max-w-prose text-base text-pop-ink/80 lg:text-lg">{text}</span>
      <span className="mt-auto space-y-2.5">
        <span aria-hidden className="flex gap-1.5">
          {Array.from({ length: 6 }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i ? "bg-pop-ink/20" : "bg-pop-ink"}`} />)}
        </span>
        <span className="block text-sm font-bold">{note}</span>
      </span>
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
    <div className={`${page} lg:grid lg:max-w-6xl lg:grid-cols-[5fr_7fr] lg:content-center lg:gap-x-16 lg:space-y-0 lg:py-16`}>
      <div className="space-y-3 lg:pt-2">
        <Link href="/account" className={textLink}>Back to your account</Link>
        <h1 className="display text-4xl leading-[1.05] font-extrabold text-balance lg:text-6xl">Apply to work on Xoto</h1>
        <p className="text-muted-foreground lg:text-lg">Use the account you already have. You keep it as a member. You can apply for one role at a time.</p>
      </div>
      <div className="space-y-4">
        <Role href="/account/apply/professional" tint="bg-pop-sky/30" title="Registered professional" text="Counsellors, psychologists and psychiatrists. Voice and video sessions." note="Six short screens. Have your registration certificate ready." />
        <Role href="/account/apply/companion" tint="bg-pop-sun/40" title="Companion" text="Friendly, non-clinical chat. Not therapy. No qualifications needed." note="Six short screens. Your real name is never shown." />
      </div>
    </div>
  );
}

export function ApplyHome({ again = false }: { again?: boolean }) {
  return <RequireSignIn next={again ? "/account/apply/again" : "/account/apply"}><Body again={again} /></RequireSignIn>;
}
