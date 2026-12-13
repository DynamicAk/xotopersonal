// A companion editing their own card. The fields are the sign-up form's, so the same steps and checks serve both.
import { COMPANIONS, MOODS } from "./companions.ts";
import type { ProfessionalProfile } from "./backend.ts";
import { EMPTY, getApplication, missing, restore, updateApplication, type Draft } from "./onboarding.ts";
import { read, write } from "./storage.ts";

/** What `PATCH /professionals/me` accepts of a companion's card. The rest is read-only once the account is real. */
const SERVER_STEPS = ["about", "topics"] as const;
const ALL_STEPS = ["name", "vibe", "about", "prompts", "topics"] as const;

export function companionProblem(d: Draft, live: boolean): string {
  // The server keeps no languages from an edit, so a missing one must not block saving.
  const draft = live && !d.languages.length ? { ...d, languages: ["-"] } : d;
  for (const step of live ? SERVER_STEPS : ALL_STEPS) {
    const problem = missing(step, draft);
    if (problem) return problem;
  }
  return "";
}

const blank: Draft = { ...EMPTY, as: "companion", promise: true };

export function draftFromServer(p: ProfessionalProfile): Draft {
  const extra = (p.additional_data ?? {}) as { mood?: unknown; prompts?: { question?: string; answer?: string }[] };
  const prompts = Array.isArray(extra.prompts) ? extra.prompts : [];
  return {
    ...blank,
    name: p.display_name?.trim() || p.title,
    vibe: MOODS.find((m) => m.id === extra.mood)?.id ?? "",
    about: p.bio,
    prompts: [0, 1].map((i) => [prompts[i]?.question ?? "", prompts[i]?.answer ?? ""]) as Draft["prompts"],
    interests: p.specialization,
    languages: p.languages ?? [],
  };
}

type Kept = Pick<Draft, "name" | "vibe" | "about" | "prompts" | "interests" | "languages">;
const key = (id: string) => `companion.profile.${id}`;

/** A demo companion account: its listed card, with any edits kept in this browser on top. */
export function demoAccountDraft(id: string): Draft | null {
  const c = COMPANIONS.find((x) => x.id === id);
  if (!c) return null;
  const listed: Kept = { name: c.name, vibe: c.mood, about: c.about, prompts: c.prompts, interests: c.topics, languages: c.languages };
  return { ...blank, ...listed, ...read<Partial<Kept>>(key(id), {}) };
}

export function saveDemoAccount(id: string, { name, vibe, about, prompts, interests, languages }: Draft) {
  write(key(id), { name, vibe, about, prompts, interests, languages } satisfies Kept);
}

/** Someone who applied in the demo: the answers they gave at sign-up. */
export function demoApplicantDraft(): Draft | null {
  const saved = getApplication();
  if (!saved) return null;
  const answers = restore(read("onboarding", {}));
  return { ...answers, as: "companion", name: saved.displayName, vibe: saved.mood, prompts: saved.prompts, languages: saved.languages };
}

export function saveDemoApplicant(d: Draft) {
  write("onboarding", d);
  updateApplication({ displayName: d.name.trim(), mood: d.vibe, prompts: d.prompts, languages: d.languages });
}
