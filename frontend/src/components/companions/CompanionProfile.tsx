"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AboutStep, CompanionCard, NameStep, PromptsStep, TopicsStep, VibeStep } from "@/components/onboarding/ProfileSteps";
import { Chip, toggle } from "@/components/onboarding/ui";
import { cta, Loading, Offline, page, textLink } from "@/components/shared/ui";
import { TOPICS } from "@/content/onboarding";
import { useClient } from "@/hooks/useClient";
import { useOnline } from "@/hooks/useOnline";
import { backend, statusLine } from "@/services/backend";
import { ProfilePhotoUpload } from "@/components/shared/FileUpload";
import { companionProblem, demoAccountDraft, demoApplicantDraft, draftFromServer, saveDemoAccount, saveDemoApplicant } from "@/services/companionProfile";
import { MOODS } from "@/services/companions";
import type { Draft } from "@/services/onboarding";
import { getApplication } from "@/services/onboarding";
import { getUser } from "@/services/user";

type Loaded = {
  draft: Draft;
  /** Saved on the server, which takes only the about text and topics. */
  live: boolean;
  /** Why nothing can be changed yet; empty when it can. */
  locked: string;
  save: (d: Draft) => void | Promise<unknown>;
};

async function load(): Promise<Loaded | string> {
  if (await backend.hasToken()) {
    const profile = await backend.getMyProfile();
    if (!profile) return "No companion profile is saved for this account. Apply from your account.";
    const approved = profile.approval_status === "approved" && profile.verification_status === "verified";
    return {
      draft: draftFromServer(profile), live: true, locked: approved ? "" : statusLine(profile),
      save: (d) => backend.updateProfile({ title: profile.title, specialization: d.interests, bio: d.about.trim() }),
    };
  }
  const applied = demoApplicantDraft();
  if (applied) return { draft: applied, live: false, locked: getApplication()?.demoApproved ? "" : "Your profile is in review.", save: saveDemoApplicant };
  const id = getUser()?.companionId;
  const listed = id ? demoAccountDraft(id) : null;
  if (!id || !listed) return "Your account isn’t linked to a companion profile yet. Ask the Xoto team to link it.";
  return { draft: listed, live: false, locked: "", save: (d) => saveDemoAccount(id, d) };
}

export function CompanionProfile() {
  const client = useClient();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!client) return;
    let current = true;
    load().then(
      (r) => { if (current) { if (typeof r === "string") setFailed(r); else setLoaded(r); } },
      (e) => { if (current) setFailed(e instanceof Error ? e.message : "Something went wrong. Try again."); },
    );
    return () => { current = false; };
  }, [client, attempt]);

  if (failed) {
    return (
      <div className={page}>
        <h1 className="text-2xl font-semibold">Your profile</h1>
        <p role="alert" className="font-bold">{failed}</p>
        <button type="button" className={textLink} onClick={() => { setFailed(""); setAttempt((n) => n + 1); }}>Try again</button>
      </div>
    );
  }
  return loaded ? <Editor {...loaded} /> : <Loading />;
}

// Unsaved edits survive a visit to another tab; a reload drops them.
let unsaved: { by: string; draft: Draft } | null = null;

function Editor({ draft: first, live, locked, save }: Loaded) {
  const by = getUser()?.uid ?? getUser()?.phone ?? "";
  const connected = useOnline();
  const [kept, setKept] = useState(first);
  const [draft, setDraft] = useState(() => (unsaved?.by === by ? unsaved.draft : first));
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [failed, setFailed] = useState("");
  const id = useId();
  const status = useRef<HTMLParagraphElement>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(kept);
  const problem = companionProblem(draft, live);
  const update = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    unsaved = { by, draft: next };
    setDraft(next);
    setState("idle");
    setFailed("");
  };
  const mood = MOODS.find((m) => m.id === draft.vibe)?.label;
  const prompts = draft.prompts.filter(([q, a]) => q && a.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problem || locked || !changed) return;
    setState("saving");
    setFailed("");
    try {
      await save(draft);
      unsaved = null;
      setKept(draft);
      setState("saved");
      // The button is disabled now: hand focus to the words that say what happened.
      status.current?.focus();
    } catch (error) {
      setFailed(error instanceof Error ? error.message : "Something went wrong. Try again.");
      setState("idle");
    }
  }

  const fixed: [string, string][] = [
    ["Display name", draft.name],
    ["Kind of chat", mood ?? "Not on file"],
    ...prompts.map(([q, a]) => [q, a] as [string, string]),
    ["Languages", draft.languages.join(", ") || "Not on file"],
  ];

  return (
    <div className={`${page} lg:max-w-5xl lg:py-8`}>
      <h1 className="display text-4xl leading-none font-extrabold tracking-[-0.02em] lg:text-6xl">Your profile</h1>
      {locked && <p role="status" className="rounded-2xl bg-pop-sun p-4 font-bold text-pop-ink">{locked} You can edit once you’re approved.</p>}
      <Offline online={connected} />

      <div className="space-y-8 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-10 lg:space-y-0">
        <form className="min-w-0 space-y-8" onSubmit={submit}>
          {live && !locked && <ProfilePhotoUpload purpose="companion_profile" />}
          <fieldset disabled={!!locked} className="min-w-0 space-y-8">
            {live ? (
              <>
                <AboutStep draft={draft} update={update} />
                <fieldset>
                  <legend className="mb-3 text-sm font-bold">Topics</legend>
                  <div className="flex flex-wrap gap-2.5">
                    {[...new Set([...TOPICS, ...kept.interests])].map((t) => <Chip key={t} name="topics" checked={draft.interests.includes(t)} onChange={() => update({ interests: toggle(draft.interests, t) })}>{t}</Chip>)}
                  </div>
                </fieldset>
              </>
            ) : (
              <>
                <NameStep draft={draft} update={update} />
                <section aria-labelledby={`${id}-mood`} className="space-y-3">
                  <h2 id={`${id}-mood`} className="text-sm font-bold">The kind of chat you’re best at</h2>
                  <VibeStep draft={draft} update={update} />
                </section>
                <AboutStep draft={draft} update={update} />
                <PromptsStep draft={draft} update={update} />
                <TopicsStep draft={draft} update={update} />
              </>
            )}
          </fieldset>

          {!locked && (
            <div className="space-y-3">
              <p ref={status} tabIndex={-1} id={`${id}-status`} role="status" className="text-sm font-bold">{(changed && problem) || (state === "saved" ? (live ? "Saved." : "Saved in this browser. (Demo: members still see the old card.)") : changed ? "You have unsaved changes." : "No changes to save.")}</p>
              {failed && <p role="alert" className="text-sm font-bold text-destructive">{failed}</p>}
              <button type="submit" className={`${cta} lg:w-fit lg:px-10`} disabled={!changed || !!problem || state === "saving" || !connected} aria-describedby={`${id}-status`}>{state === "saving" ? "Saving…" : "Save changes"}</button>
              {changed && <button type="button" className={textLink} onClick={() => { unsaved = null; setDraft(kept); setFailed(""); }}>Discard changes</button>}
            </div>
          )}
        </form>

        <div className="space-y-6 lg:sticky lg:top-6">
          <section aria-labelledby={`${id}-preview`} className="space-y-2">
            <h2 id={`${id}-preview`} className="text-lg font-semibold">Preview</h2>
            <CompanionCard name={draft.name.trim()} mood={mood} about={draft.about.trim()} prompts={draft.prompts} topics={draft.interests} languages={draft.languages} />
          </section>
          {live && (
            <section aria-labelledby={`${id}-fixed`} className="space-y-2">
              <h2 id={`${id}-fixed`} className="text-lg font-semibold">Set by Xoto</h2>
              <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
                {fixed.map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-4 py-3"><dt className="text-muted-foreground">{k}</dt><dd className="ml-auto min-w-0 text-right font-bold [overflow-wrap:anywhere]">{v}</dd></div>)}
              </dl>
              <p className="text-sm text-muted-foreground">To change these, contact the Xoto team.</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
