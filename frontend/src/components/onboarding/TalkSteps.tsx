"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Chip, Choice, toggle } from "@/components/onboarding/ui";
import { Loading, textLink } from "@/components/shared/ui";
import { ProfessionalRow } from "@/components/therapy/ProfessionalRow";
import { CONCERNS } from "@/content/concerns";
import { LANGUAGES } from "@/content/onboarding";
import { type Draft, matchFilters } from "@/services/onboarding";
import { demoAuth } from "@/services/firebase";
import { filterProfessionals, listDirectoryProfessionals, PROFESSIONALS, type DirectoryProfessional } from "@/services/professionals";
import type { Professional } from "@/services/types";

export interface StepProps {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
}

export function MindStep({ draft, update }: StepProps) {
  const pick = (concerns: string[]) => update({ concerns });
  return (
    <fieldset>
      <legend className="sr-only">What’s on your mind</legend>
      <div className="flex flex-wrap gap-2.5">
        {CONCERNS.map((c) => <Chip key={c.id} name="concerns" checked={draft.concerns.includes(c.id)} onChange={() => pick(toggle(draft.concerns, c.id))}>{c.label}</Chip>)}
        <Chip name="concerns" checked={!draft.concerns.length} onChange={() => pick([])}>I’m not sure</Chip>
      </div>
    </fieldset>
  );
}

export function LanguageStep({ draft, update }: StepProps) {
  return (
    <fieldset>
      <legend className="sr-only">Language</legend>
      <div className="flex flex-wrap gap-2.5">
        {["", ...LANGUAGES].map((l) => <Chip key={l} type="radio" name="language" checked={draft.language === l} onChange={() => update({ language: l })}>{l || "Any language"}</Chip>)}
      </div>
    </fieldset>
  );
}

export function HowStep({ draft, update }: StepProps) {
  const options: [Draft["mode"], string, string][] = [
    ["voice", "Voice", "A call with a registered professional, camera off."],
    ["video", "Video", "Face to face with a registered professional."],
    ["", "I’m not sure", "Show me everything."],
  ];
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">How you would like to talk</legend>
      {options.map(([value, title, line]) => <Choice key={value} name="mode" checked={draft.mode === value} onChange={() => update({ mode: value })} title={title} text={line} />)}
    </fieldset>
  );
}

export function Matches({ draft }: Pick<StepProps, "draft">) {
  const [list, setList] = useState<(Professional | DirectoryProfessional)[] | null>(demoAuth ? PROFESSIONALS : null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (demoAuth) return;
    let active = true;
    listDirectoryProfessionals().then(
      (loaded) => { if (active) setList(loaded); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [attempt]);
  if (failed) return <div role="alert">
    <p>We couldn’t load professionals.</p>
    <button type="button" className={textLink} onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Try again</button>
  </div>;
  if (!list) return <Loading label="Loading professionals" />;
  const found = filterProfessionals(list, matchFilters(draft));
  return (
    <div className="space-y-4">
      {!found.length && <p role="status" className="rounded-2xl bg-muted p-4 text-[15px]">{list.length ? "Nobody fits all of that yet. Here is every professional." : "No professionals are listed yet."}</p>}
      <ul className="space-y-2">
        {(found.length ? found : list).map((p) => <li key={p.id}><ProfessionalRow p={p} /></li>)}
      </ul>
      <Link href="/people" className={textLink}>See everyone</Link>
    </div>
  );
}
