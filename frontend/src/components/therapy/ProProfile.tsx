"use client";

import { useEffect, useId, useReducer, useRef, useState } from "react";
import { Chip, toggle } from "@/components/onboarding/ui";
import { Avatar, cta, Loading, Offline, page, rupees, textLink } from "@/components/shared/ui";
import { AREAS } from "@/content/apply";
import { PricingCard } from "@/components/therapy/PricingCard";
import { useClient } from "@/hooks/useClient";
import { useOnline } from "@/hooks/useOnline";
import { backend, type ProfessionalProfile, statusLine } from "@/services/backend";
import { ProfilePhotoUpload } from "@/components/shared/FileUpload";
import { DEMO_PRO, loadDemoProfile, type ProfileEdit, profileProblem, saveDemoProfile } from "@/services/pro";

const field = "w-full rounded-xl border border-input bg-background px-4 py-3 text-base font-semibold";

type Loaded = { profile: ProfessionalProfile; live: boolean };

// Unsaved edits survive a visit to another tab; a reload drops them.
let draft: { id: string; edit: ProfileEdit } | null = null;

export function ProProfile() {
  const client = useClient();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState("");
  const [attempt, retry] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (!client) return;
    let current = true;
    (async () => {
      try {
        const live = await backend.hasToken();
        const profile = live ? await backend.getMyProfile() : loadDemoProfile();
        if (!current) return;
        if (profile) setLoaded({ profile, live });
        else setFailed("No professional profile is saved for this account. Ask the Xoto team to add it.");
      } catch (e) {
        if (current) setFailed(e instanceof Error ? e.message : "Something went wrong. Try again.");
      }
    })();
    return () => { current = false; };
  }, [client, attempt]);

  if (failed) {
    return (
      <div className={page}>
        <h1 className="text-2xl font-semibold">Your profile</h1>
        <p role="alert" className="font-bold">{failed}</p>
        <button type="button" className={textLink} onClick={() => { setFailed(""); retry(); }}>Try again</button>
      </div>
    );
  }
  return loaded ? <Editor {...loaded} /> : <Loading />;
}

function Editor({ profile, live }: Loaded) {
  const connected = useOnline();
  const [kept, setKept] = useState<ProfileEdit>({ title: profile.title, specialization: profile.specialization, bio: profile.bio });
  const [edit, setEdit] = useState<ProfileEdit>(() => (draft?.id === profile.professional_id ? draft.edit : kept));
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [failed, setFailed] = useState("");
  const id = useId();
  const status = useRef<HTMLParagraphElement>(null);
  const problem = profileProblem(edit);
  const changed = JSON.stringify(edit) !== JSON.stringify(kept);
  const untitled = !edit.title.trim();
  const change = (patch: Partial<ProfileEdit>) => {
    const next = { ...edit, ...patch };
    draft = { id: profile.professional_id, edit: next };
    setEdit(next);
    setState("idle");
    setFailed("");
  };
  // The server only lets an approved, verified profile change.
  const editable = profile.approval_status === "approved" && profile.verification_status === "verified";
  // The same areas as the application, stored as the member-side concern ids so members who filter by one still find you.
  const topics = [...AREAS, ...profile.specialization.filter((s) => !AREAS.some((a) => a.value === s)).map((s) => ({ value: s, label: s }))];
  const areaLabel = (v: string) => topics.find((t) => t.value === v)?.label ?? v;
  const name = live ? null : DEMO_PRO.name;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (problem || !editable || !changed) return;
    const body = { ...edit, title: edit.title.trim(), bio: edit.bio.trim() };
    setState("saving");
    setFailed("");
    try {
      if (live) await backend.updateProfile(body);
      else saveDemoProfile(body);
      draft = null;
      setKept(body);
      setEdit(body);
      setState("saved");
      // The button is disabled now: hand focus to the words that say what happened.
      status.current?.focus();
    } catch (error) {
      setFailed(error instanceof Error ? error.message : "Something went wrong. Try again.");
      setState("idle");
    }
  }

  const rating = profile.rating_count ? `${profile.rating_average?.toFixed(1)} from ${profile.rating_count}` : "No ratings yet";
  const fixed: [string, string][] = [
    ["Qualifications", profile.qualifications.join(", ") || "None on file"],
    ...(live ? [] : ([["Registration", DEMO_PRO.registration], ["Languages", DEMO_PRO.languages.join(", ")], ["Session price", `${rupees(DEMO_PRO.priceInr)} for ${DEMO_PRO.blockMinutes} min`]] as [string, string][])),
    ["Rating", rating],
  ];

  return (
    <div className={`${page} lg:max-w-5xl lg:py-8`}>
      <h1 className="text-2xl font-semibold">Your profile</h1>
      <p role="status" className={`font-bold text-pop-ink ${editable ? "w-fit rounded-full bg-pop-mint px-4 py-1.5 text-sm" : "rounded-2xl bg-pop-sun p-4"}`}>{editable ? "Approved and verified." : statusLine(profile)}</p>
      <Offline online={connected} />

      <div className="space-y-8 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-10 lg:space-y-0">
        <div className="min-w-0 space-y-8">
        <form className="space-y-5" onSubmit={save}>
          {live && editable && <ProfilePhotoUpload purpose="therapist_profile" />}
          <h2 className="text-lg font-semibold">What clients read</h2>
          <div className="space-y-2">
            <label htmlFor={`${id}-title`} className="block text-sm font-bold">Title</label>
            <input id={`${id}-title`} className={`${field} h-13`} maxLength={120} value={edit.title} disabled={!editable} onChange={(e) => change({ title: e.target.value })} aria-invalid={untitled} aria-describedby={untitled ? `${id}-title-error` : undefined} />
            {untitled && <p id={`${id}-title-error`} className="text-sm font-bold text-destructive">Add a title.</p>}
          </div>
          <fieldset disabled={!editable}>
            <legend className="mb-3 text-sm font-bold">What you help with</legend>
            <div className="flex flex-wrap gap-2.5">
              {topics.map((t) => <Chip key={t.value} name="specialization" checked={edit.specialization.includes(t.value)} onChange={() => change({ specialization: toggle(edit.specialization, t.value) })}>{t.label}</Chip>)}
            </div>
          </fieldset>
          <div className="space-y-2">
            <label htmlFor={`${id}-bio`} className="block text-sm font-bold">About you</label>
            <textarea id={`${id}-bio`} className={`${field} min-h-36`} maxLength={3000} value={edit.bio} disabled={!editable} onChange={(e) => change({ bio: e.target.value })} aria-describedby={`${id}-count`} />
            <p id={`${id}-count`} className="text-right text-sm text-muted-foreground tabular-nums">{edit.bio.length} of 3000</p>
          </div>
          <p ref={status} tabIndex={-1} id={`${id}-status`} role="status" className="text-sm font-bold">{!editable ? "You can edit once your profile is approved." : (!untitled && problem) || (state === "saved" ? (live ? "Saved." : "Saved in this browser. (Demo: the public page doesn’t change.)") : changed ? "You have unsaved changes." : "No changes to save.")}</p>
          {failed && <p role="alert" className="text-sm font-bold text-destructive">{failed}</p>}
          <button type="submit" className={`${cta} lg:w-fit lg:px-10`} disabled={!editable || !changed || !!problem || state === "saving" || !connected} aria-describedby={`${id}-status`}>{state === "saving" ? "Saving…" : "Save changes"}</button>
          {changed && <button type="button" className={textLink} onClick={() => { draft = null; setEdit(kept); setFailed(""); }}>Discard changes</button>}
        </form>
        {live && <PricingCard profile={profile} editable={editable} />}
        </div>

        <div className="space-y-6 lg:sticky lg:top-6">
          <section aria-labelledby={`${id}-preview`} className="space-y-2">
            <h2 id={`${id}-preview`} className="text-lg font-semibold">Preview</h2>
            <div className="space-y-3 rounded-3xl bg-pop-sky p-4 text-pop-ink">
              <div className="flex flex-wrap items-center gap-3">
                {!live && <Avatar id={DEMO_PRO.id} className="size-16 ring-4 ring-white" />}
                <div className="min-w-0 flex-[1_1_8rem] break-words">
                  {name && <p className="display text-lg font-bold">{name}</p>}
                  <p className="text-sm font-bold [overflow-wrap:anywhere]">{edit.title}</p>
                </div>
              </div>
              {edit.bio.trim() && <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-line">{edit.bio.trim()}</p>}
              <ul className="flex flex-wrap gap-2">
                {edit.specialization.map((t) => <li key={t} className="rounded-full bg-white px-3 py-1.5 text-sm font-bold">{areaLabel(t)}</li>)}
              </ul>
            </div>
          </section>
          <section aria-labelledby={`${id}-fixed`} className="space-y-2">
            <h2 id={`${id}-fixed`} className="text-lg font-semibold">Set by Xoto</h2>
            <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
              {fixed.map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-4 py-3"><dt className="text-muted-foreground">{k}</dt><dd className="ml-auto min-w-0 text-right font-bold [overflow-wrap:anywhere]">{v}</dd></div>)}
            </dl>
            <p className="text-sm text-muted-foreground">{live ? "To change these, contact the Xoto team." : "To change these, ask the person who hired you."}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
