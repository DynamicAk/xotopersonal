"use client";

import { FileText, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Next } from "@/components/apply/Next";
import { ApplyGate } from "@/components/apply/ApplyGate";
import { ApplicationFiles, useApplicationFiles } from "@/components/apply/ApplicationFiles";
import { Frame } from "@/components/onboarding/Frame";
import { Chip, toggle } from "@/components/onboarding/ui";
import { ghost, Offline, textLink } from "@/components/shared/ui";
import { AREAS, COUNCILS, DOCUMENTS, PRO_COPY, PRO_TITLES } from "@/content/apply";
import { LANGUAGES } from "@/content/onboarding";
import { useOnline } from "@/hooks/useOnline";
import { blink } from "@/lib/eyes";
import { AREAS_MAX, BIO_MAX, BIO_MIN, buildProfessionalApplication, chars, draftKey, firstProblem, NAME_MAX, PRO_STEPS, type ProDraft, type ProStep, proStepProblem, QUALIFICATION_MAX, QUALIFICATIONS_MAX, REGISTRATION_MAX, resolveProStep, restorePro, TITLE_MAX } from "@/services/application";
import { ApiError, backend } from "@/services/backend";
import { read, write } from "@/services/storage";

const field = "w-full rounded-xl border border-input bg-background px-4 py-3 text-base font-semibold placeholder:font-medium placeholder:text-muted-foreground";
const hint = "block text-sm text-muted-foreground";
const label = "block text-sm font-bold";

interface StepProps { draft: ProDraft; update: (patch: Partial<ProDraft>) => void }

function Practice({ draft, update }: StepProps) {
  return (
    <div className="space-y-5">
      <label className="block space-y-2">
        <span className={label}>Full name</span>
        <input className={`${field} h-13`} autoComplete="name" maxLength={NAME_MAX} value={draft.name} onChange={(e) => update({ name: e.target.value })} aria-describedby="name-hint" />
        <span id="name-hint" className={hint}>Clients see this name. Write it as it appears on your registration.</span>
      </label>
      <label className="block space-y-2">
        <span className={label}>Professional title</span>
        <select className={`${field} h-13`} value={draft.title} onChange={(e) => update({ title: e.target.value })}>
          <option value="">Choose your title</option>
          {PRO_TITLES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      {draft.title === "Other" && (
        <label className="block space-y-2">
          <span className={label}>Your title</span>
          <input className={`${field} h-13`} maxLength={TITLE_MAX} placeholder="For example, Art therapist" value={draft.titleOther} onChange={(e) => update({ titleOther: e.target.value })} />
        </label>
      )}
      <label className="block space-y-2">
        <span className={label}>Years of experience</span>
        <input className={`${field} h-13 sm:w-40`} inputMode="numeric" maxLength={2} placeholder="For example, 8" value={draft.years} onChange={(e) => update({ years: e.target.value.replace(/\D/g, "") })} aria-describedby="years-hint" />
        <span id="years-hint" className={hint}>A whole number. Use 0 if you are just starting.</span>
      </label>
    </div>
  );
}

function Credentials({ draft, update }: StepProps) {
  const rows = draft.qualifications;
  const set = (i: number, value: string) => update({ qualifications: rows.map((q, j) => (j === i ? value : q)) });
  return (
    <div className="space-y-6">
      <fieldset className="space-y-3">
        <legend className={`${label} mb-2`}>Qualifications</legend>
        {rows.map((q, i) => (
          <div key={i} className="flex items-center gap-2">
            <input className={`${field} h-13 min-w-0 flex-1`} aria-label={`Qualification ${i + 1}`} maxLength={QUALIFICATION_MAX} placeholder={i === 0 ? "For example, M.Phil Clinical Psychology, NIMHANS" : "Another degree or training"} value={q} onChange={(e) => set(i, e.target.value)} />
            {rows.length > 1 && (
              <button type="button" aria-label={`Remove qualification ${i + 1}`} className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-muted" onClick={() => update({ qualifications: rows.filter((_, j) => j !== i) })}><X aria-hidden className="size-5" /></button>
            )}
          </div>
        ))}
        <button type="button" className={`${ghost} lg:w-fit lg:px-8`} disabled={rows.length >= QUALIFICATIONS_MAX || !rows[rows.length - 1].trim()} onClick={() => update({ qualifications: [...rows, ""] })}><Plus aria-hidden className="size-5" />Add another</button>
      </fieldset>
      <label className="block space-y-2">
        <span className={label}>Registered with</span>
        <select className={`${field} h-13`} value={draft.council} onChange={(e) => update({ council: e.target.value as ProDraft["council"] })} aria-describedby="council-hint">
          <option value="">Choose one</option>
          {COUNCILS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <span id="council-hint" className={hint}>Not every counsellor has an RCI or council number. If you belong to a professional association, choose it and use your membership number.</span>
      </label>
      <label className="block space-y-2">
        <span className={label}>Registration or membership number</span>
        <input className={`${field} h-13`} autoCapitalize="characters" autoComplete="off" maxLength={REGISTRATION_MAX} value={draft.registration} onChange={(e) => update({ registration: e.target.value })} />
      </label>
    </div>
  );
}

function Areas({ draft, update }: StepProps) {
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">What you help with</legend>
      <div className="flex flex-wrap gap-2.5">
        {AREAS.map((a) => (
          <Chip key={a.value} name="areas" checked={draft.areas.includes(a.value)} onChange={() => { if (draft.areas.includes(a.value) || draft.areas.length < AREAS_MAX) update({ areas: toggle(draft.areas, a.value) }); }}>{a.label}</Chip>
        ))}
      </div>
      <p role="status" className="text-sm text-muted-foreground tabular-nums">{draft.areas.length} of {AREAS_MAX} picked</p>
    </fieldset>
  );
}

function About({ draft, update }: StepProps) {
  return (
    <div className="space-y-6">
      <label className="block space-y-2">
        <span className={label}>Your bio</span>
        <textarea className={`${field} min-h-44 resize-none`} maxLength={BIO_MAX} placeholder="How you work, who you work best with, and what a first session is like." value={draft.bio} onChange={(e) => update({ bio: e.target.value })} aria-describedby="bio-hint" />
        <span id="bio-hint" className={`${hint} flex justify-between gap-4`}>
          <span>Keep phone numbers and links out of it.</span>
          <span className="shrink-0 tabular-nums">{chars(draft.bio.trim())}/{BIO_MAX} · at least {BIO_MIN}</span>
        </span>
      </label>
      <fieldset>
        <legend className={`${label} mb-3`}>Languages you work in</legend>
        <div className="flex flex-wrap gap-2.5">
          {LANGUAGES.map((l) => <Chip key={l} name="languages" checked={draft.languages.includes(l)} onChange={() => update({ languages: toggle(draft.languages, l) })}>{l}</Chip>)}
        </div>
      </fieldset>
    </div>
  );
}

function Documents({ files }: { files: ReturnType<typeof useApplicationFiles> }) {
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {DOCUMENTS.map((d) => <li key={d} className="flex min-h-14 items-center gap-3 px-4 py-3 font-bold"><FileText aria-hidden className="size-5 shrink-0" />{d}</li>)}
      </ul>
      <ApplicationFiles files={files} showOptionalNote />
    </div>
  );
}

function Send({ draft, update, edit }: StepProps & { edit: (s: ProStep) => string }) {
  const title = (draft.title === "Other" ? draft.titleOther : draft.title).trim();
  const council = COUNCILS.find((c) => c.id === draft.council)?.short ?? "";
  const rows: [string, string, ProStep][] = [
    ["Name", draft.name.trim(), "practice"],
    ["Title", title, "practice"],
    ["Experience", `${draft.years} ${draft.years === "1" ? "year" : "years"}`, "practice"],
    ["Qualifications", draft.qualifications.map((q) => q.trim()).filter(Boolean).join("; "), "credentials"],
    ["Registration", `${council} ${draft.registration.trim()}`, "credentials"],
    ["Areas", draft.areas.map((v) => AREAS.find((a) => a.value === v)?.label ?? v).join(", "), "areas"],
    ["Languages", draft.languages.join(", "), "about"],
    ["Bio", draft.bio.trim(), "about"],
  ];
  return (
    <div className="space-y-5">
      <dl className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {rows.map(([k, v, step]) => (
          <div key={k} className="flex items-start gap-3 px-4 py-3 text-[0.9375rem]">
            <dt className="w-28 shrink-0 font-bold">{k}</dt>
            <dd className="line-clamp-4 min-w-0 flex-1 [overflow-wrap:anywhere]">{v}</dd>
            <Link href={edit(step)} className={textLink} aria-label={`Change ${k.toLowerCase()}`}>Change</Link>
          </div>
        ))}
      </dl>
      <label className="flex min-h-12 cursor-pointer items-start gap-3 text-[0.9375rem] font-bold">
        <input type="checkbox" className="mt-0.5 size-6 shrink-0 accent-(--primary)" checked={draft.declared} onChange={(e) => update({ declared: e.target.checked })} />
        These details are true, and Xoto may check them with the body that registered me.
      </label>
    </div>
  );
}

function Form({ uid, reapply }: { uid: string; reapply: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const online = useOnline();
  const key = draftKey("pro", uid);
  const files = useApplicationFiles(key);
  const [draft, setDraft] = useState<ProDraft>(() => restorePro(read(key, null)));
  const [full, setFull] = useState(false);
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const behind = useRef(0);

  const wanted = params.get("step") ?? "";
  const step = resolveProStep(wanted, draft);
  const index = PRO_STEPS.indexOf(step);
  const url = (s: ProStep) => `/account/apply/professional?step=${s}`;

  useEffect(() => {
    const popped = () => { behind.current = Math.max(0, behind.current - 1); };
    window.addEventListener("popstate", popped);
    return () => window.removeEventListener("popstate", popped);
  }, []);
  // A typed or stale step is corrected in the address bar too.
  useEffect(() => { if (wanted !== step) router.replace(url(step), { scroll: false }); });

  const push = (href: string) => { behind.current += 1; router.push(href); };
  const back = () => (behind.current > 0 ? router.back() : router.replace(index > 0 ? url(PRO_STEPS[index - 1]) : "/account/apply"));

  function update(patch: Partial<ProDraft>) {
    const value = { ...draft, ...patch };
    setDraft(value);
    try { write(key, value); setFull(false); } catch { setFull(true); }
  }

  async function send() {
    if (busy.current || files.busy) return;
    const bad = firstProblem(draft);
    if (bad) { router.replace(url(bad.step)); return; }
    busy.current = true;
    setSending(true);
    setProblem("");
    try {
      await backend.applyAsProfessional({ ...buildProfessionalApplication(draft), verification_file_ids: files.ids });
    } catch (e) {
      // Already applied (another tab or device): the status is the truth, so carry on to it. When applying again, a 409 means the
      // backend has not opened that yet, and nothing was sent.
      if (reapply || !(e instanceof ApiError && e.status === 409)) {
        setProblem(reapply && e instanceof ApiError && e.status === 409 ? "Applying again isn’t open yet. Your answers are kept, so try again later." : e instanceof Error ? e.message : "Something went wrong. Try again.");
        busy.current = false;
        setSending(false);
        return;
      }
    }
    try { files.clear(); } catch { /* the draft is only a convenience */ }
    blink();
    router.replace("/account/apply");
  }

  const why = files.busy ? "Wait for the file operation to finish." : step === "send" && !online ? "You’re offline. Reconnect to send." : proStepProblem(step, draft);
  const [title, guide] = PRO_COPY[step];
  const next = PRO_STEPS[index + 1];
  const props = { draft, update };

  return (
    <Frame
      screen={step} order={index} title={title} guide={guide}
      progress={{ at: index + 1, of: PRO_STEPS.length }}
      onBack={back}
      footer={step === "send"
        ? <Next label={sending ? "Sending…" : "Send for review"} onClick={send} why={why} busy={sending} />
        : <Next label="Continue" onClick={() => push(url(next))} why={why} />}
    >
      {full && <p role="alert" className="text-sm font-bold text-destructive">This browser’s storage is full, so a refresh would lose your answers.</p>}
      <Offline online={online} />
      {step === "practice" && <Practice {...props} />}
      {step === "credentials" && <Credentials {...props} />}
      {step === "areas" && <Areas {...props} />}
      {step === "about" && <About {...props} />}
      {step === "documents" && <Documents files={files} />}
      {step === "send" && <Send {...props} edit={(s) => url(s)} />}
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
    </Frame>
  );
}

export function ProfessionalApply() {
  return <ApplyGate next="/account/apply/professional">{(uid, reapply) => <Form uid={uid} reapply={reapply} />}</ApplyGate>;
}
