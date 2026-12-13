"use client";

import { FileDownload, useStorageStatus } from "@/components/shared/FileUpload";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Chip } from "@/components/onboarding/ui";
import { cta, Loading, Offline, textLink } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";
import { type AdminApplication, type ApplicantType, appliedOn, areaLabel, classifyReview, classifySync, companionDetails, type Decision, isMissing, kindOf, LIMIT, loadApplications, matches, REASON_MAX, reasonProblem, reviewBody, type Status, STATUSES, typeChangeProblem, whoIs } from "@/services/admin";
import { chars } from "@/services/application";
import { ApiError } from "@/services/backend";
import { useAdminApi, useDenied } from "./AdminShell";

const field = "w-full rounded-xl border border-input bg-background px-4 py-3 text-base";
const FILTERS: [string, Status | ""][] = [["All", ""], ["Pending", "pending"], ["Approved", "approved"], ["Rejected", "rejected"]];
const cap = (s: string | undefined) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const KIND_LABEL: Record<ApplicantType, string> = { therapist: "Registered professional", companion: "Companion" };

interface Notice { tone: "ok" | "warn"; text: string }
type Result = Promise<string | null>;
interface Actions {
  decide: (a: AdminApplication, d: Decision, reason: string) => Result;
  changeType: (a: AdminApplication, next: ApplicantType) => Result;
}

export function Applications() {
  const router = useRouter();
  const params = useSearchParams();
  const denied = useDenied();
  const api = useAdminApi();
  const online = useOnline();
  const selected = params.get("uid");
  const asked = params.get("status");
  const status: Status | "" = STATUSES.includes(asked as Status) ? (asked as Status) : "";
  const [attempt, setAttempt] = useState(0);
  const [refetch, setRefetch] = useState(0);
  const [data, setData] = useState<{ key: string; items: AdminApplication[]; partial: boolean } | null>(null);
  const [failed, setFailed] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [toSync, setToSync] = useState<{ uid: string; label: string }[]>([]);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const key = `${status}:${attempt}`;

  useEffect(() => {
    let current = true;
    loadApplications(api, status || undefined).then(
      (r) => { if (current) { setFailed(""); setData({ key, items: r.items, partial: r.partial }); } },
      (e) => {
        if (!current) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return denied();
        setFailed(e instanceof Error ? e.message : "Something went wrong. Try again.");
      },
    );
    return () => { current = false; };
  }, [api, status, key, refetch, denied]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);

  const loading = !failed && (!data || data.key !== key);
  const items = data && data.key === key ? data.items : [];
  const visible = items.filter((a) => matches(a, query));
  const current = items.find((a) => a.professional_id === selected) ?? null;
  const listHref = `/admin/applications${status ? `?status=${status}` : ""}`;
  const itemHref = (uid: string) => `/admin/applications?uid=${encodeURIComponent(uid)}${status ? `&status=${status}` : ""}`;
  const reload = () => { setFailed(""); setAttempt((n) => n + 1); };
  const patchItem = (uid: string, change: Partial<AdminApplication>) => setData((d) => d && { ...d, items: d.items.map((a) => (a.professional_id === uid ? { ...a, ...change } : a)) });

  const actions: Actions = {
    async decide(app, decision, reason) {
      const uid = app.professional_id;
      const label = whoIs(app);
      const outcome = await api.review(uid, reviewBody(decision, reason)).then(() => classifyReview(null), classifyReview);
      const leave = () => {
        // In the Pending view the item is gone; in the others it stays with its new status, so read the list again.
        if (status === "pending") setData((d) => d && { ...d, items: d.items.filter((a) => a.professional_id !== uid) });
        else setRefetch((n) => n + 1);
        router.replace(listHref);
      };
      switch (outcome.kind) {
        case "done":
          leave();
          setNotice({ tone: "ok", text: `${label} was ${decision === "approve" ? "approved" : "rejected"}.` });
          return null;
        case "needs-sync":
          leave();
          setToSync((list) => [...list.filter((s) => s.uid !== uid), { uid, label }]);
          setNotice({ tone: "warn", text: `${label} was approved, but their access did not update yet. Sync it below.` });
          return null;
        case "already":
          leave();
          setRefetch((n) => n + 1);
          setNotice({ tone: "warn", text: `${label} was already reviewed by someone else.` });
          return null;
        case "gate":
          denied();
          return null;
        default:
          return outcome.message;
      }
    },
    async changeType(app, next) {
      try {
        await api.setApplicantType(app.professional_id, next);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { denied(); return null; }
        // An admin is better served by the server's own reason than by the flattened sentence.
        return isMissing(e) ? "The server can’t change the type yet." : e instanceof ApiError ? e.detail ?? e.message : e instanceof Error ? e.message : "Something went wrong. Try again.";
      }
      patchItem(app.professional_id, { applicant_type: next });
      setNotice({ tone: "ok", text: `${whoIs(app)} is now applying as ${KIND_LABEL[next].toLowerCase()}.` });
      return null;
    },
  };

  async function sync(uid: string): Result {
    const outcome = await api.syncRole(uid).then(() => classifySync(null), classifySync);
    if (outcome.kind === "done") {
      setToSync((list) => list.filter((s) => s.uid !== uid));
      setNotice({ tone: "ok", text: "Access updated." });
      return null;
    }
    if (outcome.kind === "gate") { denied(); return null; }
    return outcome.kind === "failed" || outcome.kind === "blocked" ? outcome.message : "Something went wrong. Try again.";
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div>
          <h1 className="text-2xl font-semibold">Applications</h1>
          <p className="text-sm text-muted-foreground tabular-nums">{loading ? "Loading" : `${visible.length} shown${items.length >= LIMIT ? `. The server returned its first ${LIMIT}.` : ""}`}</p>
        </div>
        <button type="button" className={textLink} onClick={reload}>Refresh</button>
      </div>
      <Offline online={online} />
      {notice && <p ref={noticeRef} tabIndex={-1} role="status" className={`rounded-2xl p-4 font-bold text-pop-ink ${notice.tone === "ok" ? "bg-pop-mint" : "bg-pop-sun"}`}>{notice.text}</p>}
      {toSync.map((s) => <SyncRow key={s.uid} label={s.label} onSync={() => sync(s.uid)} />)}

      <fieldset className={`flex flex-wrap gap-2.5 ${selected ? "max-lg:hidden" : ""}`}>
        <legend className="sr-only">Status</legend>
        {FILTERS.map(([label, value]) => (
          <Chip key={label} type="radio" name="status" checked={status === value} onChange={() => { setNotice(null); router.replace(value ? `/admin/applications?status=${value}` : "/admin/applications"); }}>{label}</Chip>
        ))}
      </fieldset>
      <input type="search" aria-label="Search applications" placeholder="Search name, title, email or ID" className={`${field} ${selected ? "max-lg:hidden" : ""}`} value={query} onChange={(e) => setQuery(e.target.value)} />

      {failed ? (
        <div className="space-y-2">
          <p role="alert" className="font-bold">{failed}</p>
          <button type="button" className={textLink} onClick={reload}>Try again</button>
        </div>
      ) : loading ? (
        <Loading label="Loading applications" />
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-8">
          <nav aria-label="Applications" className={selected ? "max-lg:hidden" : ""}>
            {data?.partial && status !== "pending" && status !== "" && <p className="mb-2 rounded-2xl bg-pop-sun p-4 text-sm font-bold text-pop-ink">The server only lists pending applications so far.</p>}
            {data?.partial && status === "" && <p className="mb-2 text-sm text-muted-foreground">The server only lists pending applications so far.</p>}
            {visible.length ? (
              <ul className="space-y-2">
                {visible.map((a) => (
                  <li key={a.professional_id}>
                    <Link href={itemHref(a.professional_id)} aria-current={a.professional_id === selected ? "page" : undefined} className="group block min-h-14 rounded-2xl border border-border bg-card p-4 aria-[current=page]:border-pop-ink aria-[current=page]:bg-pop-sun aria-[current=page]:text-pop-ink">
                      <span className="block font-bold [overflow-wrap:anywhere]">{whoIs(a)}</span>
                      <span className="block text-sm text-muted-foreground [overflow-wrap:anywhere] group-aria-[current=page]:text-pop-ink">{[a.display_name && a.title, kindOf(a), cap(a.approval_status), appliedOn(a.created_at)].filter(Boolean).join(" · ")}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl border border-border bg-card p-4">{items.length ? "No application matches that search." : status ? `No ${status} applications.` : "No applications yet."}</p>
            )}
          </nav>
          {selected && (
            <section aria-label="Application" className="min-w-0 space-y-5">
              <Link href={listHref} className={`${textLink} lg:hidden`}>← All applications</Link>
              {current ? <Detail key={current.professional_id} app={current} actions={actions} online={online} /> : (
                <p className="rounded-2xl border border-border bg-card p-4">That application isn’t in this list. It may have been reviewed already, or filtered out.</p>
              )}
            </section>
          )}
          {!selected && visible.length > 0 && <p className="hidden rounded-2xl border border-dashed border-border p-6 text-muted-foreground lg:block">Pick an application to read it.</p>}
        </div>
      )}
    </div>
  );
}

function SyncRow({ label, onSync }: { label: string; onSync: () => Result }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const locked = useRef(false);
  async function go() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setProblem("");
    const message = await onSync();
    locked.current = false;
    setBusy(false);
    if (message) setProblem(message);
  }
  return (
    <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
      <p className="font-bold">{label}: approved, access not updated</p>
      <p className="text-sm text-muted-foreground">The approval is saved. Their sign-in still needs to learn about it.</p>
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      <button type="button" className={cta} disabled={busy} onClick={go}>{busy ? "Syncing…" : "Sync access"}</button>
    </div>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 max-w-full font-bold [overflow-wrap:anywhere]">{children}</dd></div>;
}

function Detail({ app, actions, online }: { app: AdminApplication; actions: Actions; online: boolean }) {
  const date = appliedOn(app.created_at);
  const qualifications = app.qualifications?.filter(Boolean) ?? [];
  const docs = app.verification_document_paths?.length ?? 0;
  const files = app.verification_file_ids ?? [];
  const storage = useStorageStatus();
  const kind = kindOf(app);
  const companion = companionDetails(app);
  const knowsWho = !!app.display_name?.trim() || !!app.applicant_type;
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">{whoIs(app)}</h2>
        {app.display_name && app.title && <p className="[overflow-wrap:anywhere]">{app.title}</p>}
      </div>
      {!knowsWho && <p className="rounded-2xl bg-pop-sun p-4 text-sm font-bold text-pop-ink">The server does not send this applicant’s name or kind yet, so they are known by their title and account ID.</p>}
      <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
        {app.approval_status && <Row k="Status">{cap(app.approval_status)}</Row>}
        {kind && <Row k="Applying as">{kind}</Row>}
        {date && <Row k="Applied">{date}</Row>}
        {app.email && <Row k="Email">{app.email}</Row>}
        {typeof app.experience_years === "number" && <Row k="Experience">{app.experience_years} {app.experience_years === 1 ? "year" : "years"}</Row>}
        {app.registration_number && <Row k="Registration">{app.registration_number}</Row>}
        {!!app.languages?.length && <Row k="Languages">{app.languages.join(", ")}</Row>}
        {!!app.specialization?.length && <Row k="Areas">{app.specialization.map(areaLabel).join(", ")}</Row>}
        <Row k="Documents">
          {docs + files.length ? `${docs + files.length} attached` : "None attached"}
          {storage && files.map((id, index) => <FileDownload key={id} fileId={id} label={`Download document ${index + 1}`} />)}
        </Row>
        <Row k="Account ID"><span className="tabular-nums">{app.professional_id}</span></Row>
      </dl>
      {!!qualifications.length && (
        <section className="space-y-2">
          <h3 className="text-sm font-bold">Qualifications</h3>
          <ul className="list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">{qualifications.map((q, i) => <li key={`${q}-${i}`}>{q}</li>)}</ul>
        </section>
      )}
      {app.bio?.trim() && (
        <section className="space-y-2">
          <h3 className="text-sm font-bold">About them</h3>
          <p className="whitespace-pre-line [overflow-wrap:anywhere]">{app.bio.trim()}</p>
        </section>
      )}
      {(companion.mood || companion.prompts.length > 0) && (
        <section className="space-y-2">
          <h3 className="text-sm font-bold">Companion details</h3>
          {companion.mood && <p className="[overflow-wrap:anywhere]"><span className="text-muted-foreground">Kind of chat: </span><span className="font-bold">{companion.mood}</span></p>}
          {companion.prompts.map((p) => <p key={p.question} className="[overflow-wrap:anywhere]"><span className="block text-sm text-muted-foreground">{p.question}</span>{p.answer}</p>)}
        </section>
      )}
      {app.review_reason && app.approval_status !== "pending" && (
        <section className="space-y-1">
          <h3 className="text-sm font-bold">Reason given</h3>
          <p className="[overflow-wrap:anywhere]">{app.review_reason}</p>
        </section>
      )}
      {app.approval_status === "pending" && <Review app={app} actions={actions} online={online} />}
    </div>
  );
}

/** The type change sits with the decision, because it changes what an approval means. It is hidden while the server does not say the type. */
function TypeChange({ app, change }: { app: AdminApplication; change: (next: ApplicantType) => Result }) {
  const id = useId();
  const current = app.applicant_type;
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const locked = useRef(false);
  if (current !== "therapist" && current !== "companion") return null;
  const next: ApplicantType = current === "therapist" ? "companion" : "therapist";
  const invalid = typeChangeProblem(current, next, agreed);

  async function send() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setProblem("");
    const message = await change(next);
    locked.current = false;
    setBusy(false);
    if (message) { setProblem(message); setConfirming(false); }
    else { setOpen(false); setConfirming(false); setAgreed(false); }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm"><span className="text-muted-foreground">Applying as </span><span className="font-bold">{KIND_LABEL[current]}</span>. Approving confirms this.</p>
      {!open ? (
        <button type="button" className={textLink} onClick={() => setOpen(true)}>Change to {KIND_LABEL[next].toLowerCase()}</button>
      ) : (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <label htmlFor={`${id}-ok`} className="flex min-h-11 items-start gap-3 text-sm font-bold">
            <input id={`${id}-ok`} type="checkbox" className="mt-0.5 size-5 shrink-0" checked={agreed} disabled={confirming || busy} onChange={(e) => setAgreed(e.target.checked)} />
            The applicant has agreed to change this application to {KIND_LABEL[next].toLowerCase()}.
          </label>
          {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
          {!confirming ? (
            <div className="flex flex-wrap items-center gap-x-6">
              <button type="button" className={`${cta} lg:w-fit lg:px-8`} disabled={!!invalid} onClick={() => setConfirming(true)}>Change type…</button>
              <button type="button" className={textLink} onClick={() => { setOpen(false); setAgreed(false); setProblem(""); }}>Cancel</button>
            </div>
          ) : (
            <div role="group" aria-label="Confirm" className="space-y-3">
              <p className="font-bold [overflow-wrap:anywhere]">Change {whoIs(app)} to {KIND_LABEL[next].toLowerCase()}? This is sent now.</p>
              <div className="flex flex-wrap items-center gap-x-6">
                <button type="button" className={`${cta} lg:w-fit lg:px-8`} disabled={busy} onClick={send}>{busy ? "Saving…" : "Confirm change"}</button>
                <button type="button" className={textLink} disabled={busy} onClick={() => setConfirming(false)}>Back</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Review({ app, actions, online }: { app: AdminApplication; actions: Actions; online: boolean }) {
  const id = useId();
  const [decision, setDecision] = useState<Decision | null>(null);
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const locked = useRef(false);
  const invalid = reasonProblem(reason);
  const approve = decision === "approve";
  const reasonLength = chars(reason.trim());
  let reviewLabel = "Choose a decision";
  if (decision) {
    if (reasonLength === 0) reviewLabel = "Enter a reason";
    else if (invalid) reviewLabel = "Shorten the reason";
    else reviewLabel = approve ? "Review approval" : "Review rejection";
  }

  async function confirm() {
    if (locked.current || !decision || invalid) return;
    locked.current = true;
    setBusy(true);
    setProblem("");
    const message = await actions.decide(app, decision, reason);
    // On success this form is gone; a message means it stays, with the same words in it.
    locked.current = false;
    setBusy(false);
    if (message) { setProblem(message); setConfirming(false); }
  }

  return (
    <div className="space-y-4 border-t border-border pt-5">
      <h3 className="text-lg font-semibold">Review</h3>
      <TypeChange app={app} change={(next) => actions.changeType(app, next)} />
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (decision && !invalid) setConfirming(true); }}>
        <fieldset disabled={confirming || busy} className="space-y-2">
          <legend className="sr-only">Decision</legend>
          <div className="flex flex-wrap gap-2.5">
            <Chip type="radio" name={`${id}-d`} checked={approve} onChange={() => setDecision("approve")}>Approve</Chip>
            <Chip type="radio" name={`${id}-d`} checked={decision === "reject"} onChange={() => setDecision("reject")}>Reject</Chip>
          </div>
        </fieldset>
        <div className="space-y-2">
          <label htmlFor={`${id}-r`} className="block text-sm font-bold">Reason</label>
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">Enter a reason to continue. Write it as if the applicant will read it.</p>
          <textarea id={`${id}-r`} className={`${field} min-h-28`} value={reason} required disabled={confirming || busy} onChange={(e) => { setReason(e.target.value); setProblem(""); }} aria-describedby={`${id}-hint ${id}-n`} />
          <p id={`${id}-n`} className={`text-right text-sm tabular-nums ${reasonLength > REASON_MAX ? "font-bold text-destructive" : "text-muted-foreground"}`}>{reasonLength} of {REASON_MAX}</p>
        </div>
        {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
        {!confirming ? (
          <button type="submit" className={`${cta} lg:w-fit lg:px-10`} disabled={!decision || !!invalid}>{reviewLabel}</button>
        ) : (
          <div role="group" aria-label="Confirm" className="space-y-3 rounded-2xl border border-pop-ink bg-card p-4">
            <p className="font-bold [overflow-wrap:anywhere]">{approve ? `Approve ${whoIs(app)}? They get ${app.applicant_type === "companion" ? "companion" : "professional"} access on Xoto.` : `Reject ${whoIs(app)}? Their application is closed.`}</p>
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">Your reason: “{reason.trim()}”</p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <button type="button" className={`${cta} lg:w-fit lg:px-10`} disabled={busy || !online} onClick={confirm}>{busy ? "Saving…" : `Confirm ${approve ? "approval" : "rejection"}`}</button>
              <button type="button" className={textLink} disabled={busy} onClick={() => setConfirming(false)}>Change it</button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
