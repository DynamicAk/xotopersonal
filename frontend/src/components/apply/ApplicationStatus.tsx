"use client";

import { BadgeCheck, CircleAlert, Clock, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { NextSteps } from "@/components/onboarding/ProfileSteps";
import { cta, textLink } from "@/components/shared/ui";
import { AREAS, GENERIC_NEXT, PRO_NEXT, SHOW_REVIEW_REASON } from "@/content/apply";
import type { Door, ProfessionalProfile } from "@/services/backend";
import { homeFor } from "@/services/door";

// The same kind of application when the backend says which it was; otherwise the chooser.
const AGAIN: Record<string, string> = { therapist: "/account/apply/professional", companion: "/account/apply/companion", "": "/account/apply/again" };
const HOME: Record<Door, string> = { member: "", companion: "Open your companion profile", therapist: "Open your workspace", admin: "Open the admin dashboard" };

const STATE: Record<ProfessionalProfile["approval_status"], { word: string; icon: LucideIcon; pill: string }> = {
  pending: { word: "In review", icon: Clock, pill: "bg-pop-sun text-pop-ink" },
  approved: { word: "Approved", icon: BadgeCheck, pill: "bg-pop-mint text-pop-ink" },
  rejected: { word: "Not approved", icon: CircleAlert, pill: "border border-input bg-muted text-foreground" },
  suspended: { word: "Suspended", icon: CircleAlert, pill: "border border-input bg-muted text-foreground" },
};

// Blank until the backend says which kind this is; the page heading already says "Your application".
const kind = (p: ProfessionalProfile) => (p.applicant_type === "therapist" ? "Registered professional" : p.applicant_type === "companion" ? "Companion" : "");
// Some areas are stored as the member-side concern ids; show the words.
const areaLabel = (v: string) => AREAS.find((a) => a.value === v)?.label ?? v;

/** What the server holds, row by row. Only what it sent back is shown, so nothing is ever claimed as saved that was not. */
function Held({ p }: { p: ProfessionalProfile }) {
  const rows: [string, string][] = [
    ["Title", p.title],
    ["Registration", p.registration_number ?? ""],
    ["Experience", typeof p.experience_years === "number" ? `${p.experience_years} ${p.experience_years === 1 ? "year" : "years"}` : ""],
    ["Areas", p.specialization?.map(areaLabel).join(", ") ?? ""],
    ["Languages", p.languages?.join(", ") ?? ""],
  ];
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <dl className="space-y-2 rounded-2xl border border-border bg-card p-4 text-[0.9375rem]">
      {shown.map(([k, v]) => (
        <div key={k} className="flex gap-3">
          <dt className="w-28 shrink-0 font-bold">{k}</dt>
          <dd className="min-w-0 flex-1 [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Where an application stands, from the backend's answer. "Check again" asks it afresh: that is how an approval reaches a signed-in browser. */
export function ApplicationStatus({ profile, door, onCheck }: { profile: ProfessionalProfile; door: Door; onCheck: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const state = STATE[profile.approval_status];
  const Icon = state.icon;
  const arrived = profile.approval_status === "approved" && door !== "member";

  async function check() {
    setBusy(true);
    setProblem("");
    try {
      await onCheck();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {kind(profile) && <p className="text-sm font-bold text-muted-foreground">{kind(profile)}</p>}
      <p role="status" className={`flex w-fit items-center gap-2 rounded-full px-4 py-2 font-bold ${state.pill}`}>
        <Icon aria-hidden className="size-5" />
        {state.word}
      </p>
      {profile.approval_status === "pending" && (
        <>
          <p className="text-lg">The Xoto team is checking your details. There is nothing else to do for now.</p>
          {profile.applicant_type === "companion" ? <NextSteps /> : (
            <ol className="space-y-2">{(profile.applicant_type === "therapist" ? PRO_NEXT : GENERIC_NEXT).map((s, i) => <li key={s} className="flex gap-3 text-[0.9375rem]"><span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">{i + 1}</span>{s}</li>)}</ol>
          )}
        </>
      )}
      {profile.approval_status === "approved" && (arrived ? (
        <>
          <p className="text-lg">You’re approved. Your account is ready.</p>
          <Link className={cta} href={homeFor(door, null)}>{HOME[door]}</Link>
        </>
      ) : (
        <p className="text-lg">You’re approved. Your account is being updated, so press Check again.</p>
      ))}
      {profile.approval_status === "rejected" && (
        <>
          <p className="text-lg">We couldn’t approve this application.</p>
          {SHOW_REVIEW_REASON && profile.review_reason && <p className="rounded-2xl bg-muted p-4 text-[0.9375rem] [overflow-wrap:anywhere]">{profile.review_reason}</p>}
          <p className="text-sm text-muted-foreground">You can apply again, and you can keep using Xoto as a member meanwhile. If you think this is a mistake, contact the Xoto team.</p>
          <Link className={cta} href={AGAIN[profile.applicant_type ?? ""]}>Apply again</Link>
        </>
      )}
      {profile.approval_status === "suspended" && <p className="text-lg">This profile is suspended. Contact the Xoto team.</p>}
      <Held p={profile} />
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      {!arrived && (
        <button type="button" className={`${profile.approval_status === "approved" ? cta : "flex min-h-13 w-full items-center justify-center rounded-full border border-input px-6 text-base font-bold lg:w-fit"} disabled:opacity-60`} disabled={busy} onClick={check}>
          {busy ? "Checking…" : "Check again"}
        </button>
      )}
      <Link href="/account" className={textLink}>Back to your account</Link>
    </div>
  );
}
