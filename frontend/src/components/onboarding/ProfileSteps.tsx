"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Chip, Choice, toggle } from "@/components/onboarding/ui";
import type { StepProps } from "@/components/onboarding/TalkSteps";
import { textLink } from "@/components/shared/ui";
import { COMPANION_FACTS, LANGUAGES, NEXT_STEPS, NOT_A_THERAPIST, PROMPTS, TOPICS } from "@/content/onboarding";
import { backend, statusLine } from "@/services/backend";
import { demoAuth } from "@/services/firebase";
import { MOODS } from "@/services/companions";
import { ABOUT_MAX, ABOUT_MIN, ANSWER_MAX, NAME_MAX, type SavedApplication, type Step } from "@/services/onboarding";

const field = "w-full rounded-xl border border-input bg-background px-4 py-3 text-base font-semibold placeholder:font-medium placeholder:text-muted-foreground";

/** Who is signing in. The professional tick only picks the door: the account decides the role. */
export function RoleStep({ draft, update }: StepProps) {
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">Who is signing in</legend>
      <Choice name="as" checked={draft.as === "member"} onChange={() => update({ as: "member", pro: false })} title="I want to talk to someone" text="Chat with a companion, or book a registered professional." />
      <Choice name="as" checked={draft.as === "companion" && (demoAuth || !draft.pro)} onChange={() => update(demoAuth ? { as: "companion" } : { as: "companion", pro: false })} title="I’m a Companion" text="Be the person someone texts. Choose your hours, get paid weekly." />
      {!demoAuth && <Choice name="as" checked={draft.as === "companion" && draft.pro} onChange={() => update({ as: "companion", pro: true })} title="I’m a registered professional" text="A counsellor, psychologist or psychiatrist. Sign in, then tell us about your practice." />}
      {demoAuth && draft.as === "companion" && (
        <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl bg-muted p-4 text-[0.9375rem]">
          <input type="checkbox" className="mt-0.5 size-6 shrink-0 accent-(--primary)" checked={draft.pro} onChange={(e) => update({ pro: e.target.checked })} />
          <span>
            <span className="block font-bold">I’m a professional hired by Xoto</span>
            <span className="block text-muted-foreground">Sign in with the email address registered with Xoto.</span>
          </span>
        </label>
      )}
    </fieldset>
  );
}

/** Companion chat and a registered professional are different things: ask first, then branch. */
export function WantStep({ draft, update }: StepProps) {
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">What you are looking for</legend>
      <Choice name="want" checked={draft.want === "companion"} onChange={() => update({ want: "companion" })} title="A companion to chat with" text="Friendly, text-first chat, charged per minute. The first minute is free." />
      <Choice name="want" checked={draft.want === "professional"} onChange={() => update({ want: "professional" })} title="A registered professional" text="Voice or video sessions with a counsellor or therapist." />
    </fieldset>
  );
}

export function NameStep({ draft, update, onEnter }: StepProps & { onEnter?: () => void }) {
  return (
    <label className="block space-y-2">
      <span className="block text-sm font-bold">Display name</span>
      <input className={`${field} h-13`} autoComplete="nickname" maxLength={NAME_MAX} placeholder={draft.as === "companion" ? "A first name or a nickname" : "What should we call you?"} value={draft.name} onChange={(e) => update({ name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter?.(); } }} aria-describedby="name-hint" />
      <span id="name-hint" className="block text-sm text-muted-foreground">Up to {NAME_MAX} characters.</span>
    </label>
  );
}

/** A member picks what they enjoy, optionally. A companion picks what they talk about, and the languages they text in. */
export function TopicsStep({ draft, update }: StepProps) {
  const companion = draft.as === "companion";
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-3 text-sm font-bold">{companion ? "Topics" : "Things you enjoy talking about"}</legend>
        <div className="flex flex-wrap gap-2.5">
          {[...new Set([...TOPICS, ...draft.interests])].map((t) => <Chip key={t} name="topics" checked={draft.interests.includes(t)} onChange={() => update({ interests: toggle(draft.interests, t) })}>{t}</Chip>)}
        </div>
      </fieldset>
      {companion && (
        <fieldset>
          <legend className="mb-3 text-sm font-bold">Languages you text in</legend>
          <div className="flex flex-wrap gap-2.5">
            {LANGUAGES.map((l) => <Chip key={l} name="languages" checked={draft.languages.includes(l)} onChange={() => update({ languages: toggle(draft.languages, l) })}>{l}</Chip>)}
          </div>
        </fieldset>
      )}
    </div>
  );
}

export function VibeStep({ draft, update }: StepProps) {
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">The kind of chat you are best at</legend>
      {MOODS.map((m) => <Choice key={m.id} name="vibe" checked={draft.vibe === m.id} onChange={() => update({ vibe: m.id })} title={m.label} text={m.line} />)}
    </fieldset>
  );
}

export function AboutStep({ draft, update }: StepProps) {
  return (
    <label className="block space-y-2">
      <span className="block text-sm font-bold">A line or two about you</span>
      <textarea className={`${field} min-h-36 resize-none`} maxLength={ABOUT_MAX} placeholder="Example: I like slow evening chats about music and cricket. I never judge." value={draft.about} onChange={(e) => update({ about: e.target.value })} aria-describedby="about-hint" />
      <span id="about-hint" className="flex justify-between gap-4 text-sm text-muted-foreground">
        <span>Keep phone numbers, links and social handles out of it.</span>
        <span className="shrink-0 tabular-nums">{draft.about.length}/{ABOUT_MAX} · at least {ABOUT_MIN}</span>
      </span>
    </label>
  );
}

export function PromptsStep({ draft, update }: StepProps) {
  const set = (i: number, q: string, a: string) => update({ prompts: draft.prompts.map((p, j) => (j === i ? [q, a] : p)) as [string, string][] });
  return (
    <div className="space-y-5">
      {draft.prompts.map(([q, a], i) => (
        <div key={i} className="space-y-2">
          <label className="block space-y-2">
            <span className="block text-sm font-bold">Prompt {i + 1}</span>
            <select className={`${field} h-13`} value={q} onChange={(e) => set(i, e.target.value, a)}>
              <option value="">Choose a prompt</option>
              {[...new Set([...PROMPTS, ...(q ? [q] : [])])].map((p) => <option key={p} value={p} disabled={p !== q && draft.prompts.some(([x]) => x === p)}>{p}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="sr-only">Your answer to prompt {i + 1}</span>
            <textarea className={`${field} min-h-24 resize-none`} maxLength={ANSWER_MAX} placeholder="In your own words" value={a} onChange={(e) => set(i, q, e.target.value)} />
          </label>
        </div>
      ))}
    </div>
  );
}

/** A companion's card as people see it, in the one companion scheme. */
export function CompanionCard({ name, mood, about, prompts, topics, languages }: { name: string; mood?: string; about: string; prompts: [string, string][]; topics: string[]; languages: string[] }) {
  return (
    <article className="min-w-0 space-y-4 rounded-3xl border-2 border-pop-ink bg-pop-sun p-5 text-pop-ink">
      <header>
        <p className="display text-4xl leading-none font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere]">{name}</p>
        <p className="mt-1 text-sm font-semibold">Companion · not a therapist{mood ? ` · ${mood}` : ""}</p>
      </header>
      {about && <p className="rounded-2xl bg-white p-4 text-lg font-semibold [overflow-wrap:anywhere]">{about}</p>}
      {prompts.filter(([q, a]) => q && a.trim()).map(([q, a]) => (
        <figure key={q} className="rounded-2xl border-2 border-pop-ink p-4">
          <figcaption className="text-sm font-bold">{q}</figcaption>
          <blockquote className="mt-1 text-lg leading-snug font-extrabold [overflow-wrap:anywhere]">{a.trim()}</blockquote>
        </figure>
      ))}
      <ul className="flex flex-wrap gap-2 text-sm font-bold">
        {topics.map((t) => <li key={t} className="rounded-full bg-pop-ink px-3.5 py-1.5 text-white">{t}</li>)}
        {languages.length > 0 && <li className="rounded-full border-2 border-pop-ink px-3.5 py-1.5">Texts in {languages.join(", ")}</li>}
      </ul>
    </article>
  );
}

/** The card as people will see it, then the one promise that has to be ticked. */
export function Preview({ draft, update, edit }: StepProps & { edit: (step: Step) => string }) {
  const mood = MOODS.find((m) => m.id === draft.vibe);
  return (
    <div className="space-y-4">
      <label className="flex min-h-12 cursor-pointer items-start gap-3 text-[0.9375rem] font-bold">
        <input type="checkbox" className="mt-0.5 size-6 shrink-0 accent-(--primary)" checked={draft.promise} onChange={(e) => update({ promise: e.target.checked })} />
        {NOT_A_THERAPIST}
      </label>
      <CompanionCard name={draft.name.trim()} mood={mood?.label} about={draft.about.trim()} prompts={draft.prompts} topics={draft.interests} languages={draft.languages} />
      <p className="text-sm">
        Change:{" "}
        {([["name", "name"], ["about", "about"], ["prompts", "prompts"], ["topics", "topics"]] as const).map(([step, label]) => (
          <Link key={step} href={edit(step)} className={`${textLink} mr-3`}>{label}</Link>
        ))}
      </p>
    </div>
  );
}

/** Shown before a companion is asked for a phone number. */
export function CompanionFacts() {
  return (
    <dl className="space-y-1.5 rounded-2xl bg-muted p-4 text-sm">
      {COMPANION_FACTS.map(([k, v]) => <div key={k}><dt className="inline font-bold">{k}: </dt><dd className="inline">{v}</dd></div>)}
    </dl>
  );
}

/** What stands between an application and going live. */
export function NextSteps() {
  return (
    <section aria-labelledby="next" className="space-y-2">
      <h2 id="next" className="text-lg font-semibold">What happens next</h2>
      <ol className="space-y-2">
        {NEXT_STEPS.map((s, i) => (
          <li key={s} className="flex gap-3 text-[0.9375rem]">
            <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Done({ application }: { application: SavedApplication | null }) {
  // With a signed-in session the backend holds the real status; otherwise this is the demo and the saved answers speak.
  const [remote, setRemote] = useState("");
  useEffect(() => {
    let live = true;
    (async () => {
      if (!(await backend.hasToken())) return;
      try {
        const line = statusLine(await backend.getMyProfile());
        if (live) setRemote(line);
      } catch {
        // Keep the saved line; the status refreshes on the next visit.
      }
    })();
    return () => { live = false; };
  }, []);
  const saved = application?.displayName ? `${application.displayName}, your profile is in review.` : "Your profile is in review.";
  return (
    <div className="space-y-5">
      <p role="status" className="rounded-2xl bg-pop-sun p-4 font-bold text-pop-ink">{remote || saved}</p>
      {application && !application.sentToBackend && <p className="rounded-2xl bg-muted p-4 text-sm">This is a proof of concept and an initial MVP: your answers are saved in this browser only. Nothing has been sent to Xoto’s server.</p>}
      <NextSteps />
      <Link href="/" className={textLink}>Back to the home page</Link>
    </div>
  );
}
