// The questions we ask once, to build a profile: for someone who wants to talk and for someone who wants to be a companion.
import type { ApplyBody } from "./backend.ts";
import { type Mood, MOODS } from "./companions.ts";
import { filterProfessionals, NO_FILTERS, PROFESSIONALS } from "./professionals.ts";
import { read, write } from "./storage.ts";
import { safeNext } from "./user.ts";

export type Path = "talk" | "match" | "companion" | "friend";
export type Step = "role" | "account" | "name" | "want" | "mind" | "language" | "how" | "topics" | "matches" | "vibe" | "about" | "prompts" | "preview" | "done";
export type As = "" | "member" | "companion";

export const NAME_MAX = 24;
export const ABOUT_MIN = 20;
export const ABOUT_MAX = 200;
export const ANSWER_MIN = 10;
export const ANSWER_MAX = 120;
// Limits of `Application` in backend/routes/professionals.py.
export const TITLE_MAX = 120;

export interface Draft {
  // Which onboarding path the visitor chose. The account itself decides the role.
  as: As;
  pro: boolean;
  name: string;
  // Someone who wants to talk: to a companion, or to a registered professional.
  want: "" | "companion" | "professional";
  concerns: string[];
  language: string;
  mode: "" | "voice" | "video";
  // A topic list for both: what a member enjoys, what a companion talks about.
  interests: string[];
  // A companion's own card.
  vibe: Mood | "";
  about: string;
  prompts: [string, string][];
  languages: string[];
  promise: boolean;
}

export const EMPTY: Draft = {
  as: "", pro: false, name: "",
  want: "", concerns: [], language: "", mode: "", interests: [],
  vibe: "", about: "", prompts: [["", ""], ["", ""]], languages: [], promise: false,
};

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** A saved draft may come from an older version, with answers and fields that no longer exist. */
export function restore(saved: Partial<Record<keyof Draft, unknown>>): Draft {
  const prompts = Array.isArray(saved.prompts) ? saved.prompts : [];
  return {
    as: saved.as === "member" || saved.as === "companion" ? saved.as : "",
    pro: saved.pro === true,
    name: text(saved.name, NAME_MAX),
    want: saved.want === "companion" || saved.want === "professional" ? saved.want : "",
    concerns: list(saved.concerns),
    language: typeof saved.language === "string" ? saved.language : "",
    mode: saved.mode === "voice" || saved.mode === "video" ? saved.mode : "",
    interests: list(saved.interests),
    vibe: MOODS.some((m) => m.id === saved.vibe) ? (saved.vibe as Mood) : "",
    about: text(saved.about, ABOUT_MAX),
    prompts: [0, 1].map((i) => {
      const [q, a] = Array.isArray(prompts[i]) ? prompts[i] : [];
      return [text(q, 80), text(a, ANSWER_MAX)] as [string, string];
    }),
    languages: list(saved.languages),
    promise: saved.promise === true,
  };
}

const STEPS: Record<Path, Step[]> = {
  talk: ["role", "account", "name", "want", "mind", "language", "how", "topics", "matches"],
  friend: ["role", "account", "name", "want", "topics"],
  companion: ["role", "account", "name", "vibe", "about", "prompts", "topics", "preview", "done"],
  match: ["mind", "language", "how", "matches"],
};

/** `ready` means signed in with age confirmed, so the front door (who you are, then your number) is not needed. */
export const stepsFor = (path: Path, ready: boolean): Step[] => STEPS[path].filter((s) => !ready || (s !== "role" && s !== "account"));

/** What is still needed before this step can be left, in words. Empty when nothing is. */
export function missing(step: Step, d: Draft, submitted = false): string {
  const answered = (s: string) => s.trim().length >= ANSWER_MIN;
  switch (step) {
    case "role": return d.as ? "" : "Pick one to continue.";
    case "want": return d.want ? "" : "Pick one to continue.";
    case "name": return d.name.trim().length < 2 ? "Add a name people can call you." : "";
    case "vibe": return d.vibe ? "" : "Pick the kind of chat you’re best at.";
    case "about": return d.about.trim().length < ABOUT_MIN ? `Write at least ${ABOUT_MIN} characters about yourself.` : "";
    case "prompts":
      if (!d.prompts.every(([q, a]) => q && answered(a))) return `Pick two prompts and answer both, ${ANSWER_MIN} characters or more each.`;
      return d.prompts[0][0] === d.prompts[1][0] ? "Pick two different prompts." : "";
    case "topics":
      if (d.as !== "companion") return "";
      return !d.interests.length ? "Pick at least one topic." : !d.languages.length ? "Pick at least one language." : "";
    case "preview": return d.promise ? "" : "Tick the box to continue.";
    case "done": return submitted ? "" : "Send your profile for review first.";
    default: return "";
  }
}

/** The step to show: the one asked for, unless something earlier still needs an answer. */
export function resolveStep(path: Path, wanted: string, ready: boolean, d: Draft = EMPTY, submitted = false): Step {
  const steps = stepsFor(path, ready);
  if (steps[0] === "role") return !wanted || wanted === "role" || !d.as ? "role" : "account";
  if (!steps.includes(wanted as Step)) return steps[0];
  // Once an application exists, its status is all that is left to show.
  if (wanted === "done" && submitted) return "done";
  for (const s of steps.slice(0, steps.indexOf(wanted as Step) + 1)) {
    if (s !== "done" && missing(s, d)) return s;
  }
  return wanted === "done" && !submitted ? "preview" : (wanted as Step);
}

/** Where a member goes after signing in: a link they were sent on, else the world they chose, else the greeting that asks. */
export const memberLanding = (next: string | null) => safeNext(next, { companion: "/friends", professional: "/therapy/home", "": "/therapy/home" }[savedWant()]);

/** Companions and professionals are separate worlds: someone who chose companions is not shown professionals unasked. */
export const hidesProfessionals = (want: Draft["want"]) => want === "companion";

// The one saved choice that the greeting, the sign-up questions and the professionals pages all read.
export const savedWant = () => restore(read("onboarding", {})).want;
export const chooseWant = (want: Draft["want"]) => write("onboarding", { ...restore(read("onboarding", {})), want });

export const matchFilters = (d: Pick<Draft, "concerns" | "language" | "mode">) =>
  ({ ...NO_FILTERS, concerns: d.concerns, languages: d.language ? [d.language] : [], modes: d.mode ? [d.mode] : [] });

export const matchPeople = (d: Pick<Draft, "concerns" | "language" | "mode">) =>
  filterProfessionals(PROFESSIONALS, matchFilters(d));

/**
 * What goes to POST /professionals/apply, and nothing more. A companion applies like any professional: the server has no
 * other route, and its `Application` model has no place for prompts, languages, a mood or a rate (it drops unknown keys).
 * Documents stay empty until Storage is open for uploads; qualifications stay empty because companions are not licensed.
 */
export const buildApplication = (d: Draft): ApplyBody => ({
  title: `${MOODS.find((m) => m.id === d.vibe)?.label ?? "Friendly"} companion`.slice(0, TITLE_MAX),
  specialization: d.interests,
  bio: d.about.trim(),
  qualifications: [],
  verification_document_paths: [],
});

/** What stays in this browser after applying: the answers the backend has no field for, and whether it was really sent. */
export interface SavedApplication {
  submittedAt: string;
  sentToBackend: boolean;
  displayName: string;
  mood: Mood | "";
  prompts: [string, string][];
  languages: string[];
  // Demo build only: there is no server to approve anyone, so these stand in for the admin's decision and the availability switch.
  demoApproved?: boolean;
  available?: boolean;
}

// Kept under "application", which signing out clears.
export const getApplication = () => read<SavedApplication | null>("application", null);
export const updateApplication = (patch: Partial<SavedApplication>) => {
  const saved = getApplication();
  if (saved) write("application", { ...saved, ...patch });
};
export const saveApplication = (d: Draft, sentToBackend: boolean, now = new Date()) =>
  write("application", { submittedAt: now.toISOString(), sentToBackend, displayName: d.name.trim(), mood: d.vibe, prompts: d.prompts, languages: d.languages } satisfies SavedApplication);
