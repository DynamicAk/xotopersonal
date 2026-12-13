// Applying as a registered professional or a companion: the answers, their checks, and the body sent to POST /professionals/apply.
import { COUNCILS, type CouncilId } from "../content/apply.ts";
import type { ApplyBody } from "./backend.ts";
import { buildApplication, type Draft } from "./onboarding.ts";

// Server limits (`Application` in backend/routes/professionals.py) plus the few rules of ours.
export const NAME_MIN = 2;
export const NAME_MAX = 60;
export const TITLE_MAX = 120;
export const YEARS_MAX = 80;
export const QUALIFICATION_MAX = 120;
export const QUALIFICATIONS_MAX = 30;
export const REGISTRATION_MIN = 3;
export const REGISTRATION_MAX = 40;
export const AREAS_MAX = 8;
export const BIO_MIN = 50;
export const BIO_MAX = 3000;

export type ProStep = "practice" | "credentials" | "areas" | "about" | "documents" | "send";
export const PRO_STEPS: ProStep[] = ["practice", "credentials", "areas", "about", "documents", "send"];

export interface ProDraft {
  name: string;
  /** One of PRO_TITLES; "Other" means `titleOther` is the title. */
  title: string;
  titleOther: string;
  years: string;
  qualifications: string[];
  council: CouncilId | "";
  registration: string;
  areas: string[];
  bio: string;
  languages: string[];
  declared: boolean;
}

export const EMPTY_PRO: ProDraft = { name: "", title: "", titleOther: "", years: "", qualifications: [""], council: "", registration: "", areas: [], bio: "", languages: [], declared: false };

/** The server counts characters (code points), not UTF-16 units, so an emoji or Hindi text is not over-counted. */
export const chars = (s: string) => [...s].length;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** A saved draft may be broken or from an older version. Take only what has the right shape. */
export function restorePro(saved: unknown): ProDraft {
  const s = (typeof saved === "object" && saved !== null ? saved : {}) as Record<string, unknown>;
  const qualifications = list(s.qualifications).slice(0, QUALIFICATIONS_MAX).map((q) => q.slice(0, QUALIFICATION_MAX));
  return {
    name: text(s.name, NAME_MAX),
    title: text(s.title, TITLE_MAX),
    titleOther: text(s.titleOther, TITLE_MAX),
    years: typeof s.years === "string" ? s.years.slice(0, 3) : "",
    qualifications: qualifications.length ? qualifications : [""],
    council: COUNCILS.some((c) => c.id === s.council) ? (s.council as CouncilId) : "",
    registration: text(s.registration, REGISTRATION_MAX),
    areas: list(s.areas).slice(0, AREAS_MAX),
    bio: text(s.bio, BIO_MAX),
    languages: list(s.languages),
    declared: s.declared === true,
  };
}

/** Drafts belong to one account, so on a shared browser the next person never sees them. */
export const draftKey = (kind: "pro" | "companion", uid: string) => `apply-${kind}.${uid}`;

const finalTitle = (d: ProDraft) => (d.title === "Other" ? d.titleOther : d.title).trim();
const cleanQualifications = (d: ProDraft) => d.qualifications.map((q) => q.trim()).filter(Boolean);
const registrationNumber = (d: ProDraft) => `${COUNCILS.find((c) => c.id === d.council)?.short ?? ""} ${d.registration.trim()}`.trim();

/** What this screen still needs, in words. Empty when nothing is. */
export function proStepProblem(step: ProStep, d: ProDraft): string {
  switch (step) {
    case "practice": {
      const name = chars(d.name.trim());
      if (name < NAME_MIN || name > NAME_MAX) return `Add your full name, ${NAME_MIN} to ${NAME_MAX} characters.`;
      if (!d.title) return "Pick your professional title.";
      const title = chars(finalTitle(d));
      if (title < 1) return "Write your professional title.";
      if (title > TITLE_MAX) return `Keep your title to ${TITLE_MAX} characters.`;
      if (!/^\d{1,2}$/.test(d.years.trim()) || Number(d.years) > YEARS_MAX) return `Years of experience is a whole number from 0 to ${YEARS_MAX}.`;
      return "";
    }
    case "credentials": {
      const q = cleanQualifications(d);
      if (!q.length) return "Add at least one qualification.";
      if (q.length > QUALIFICATIONS_MAX) return `Keep it to ${QUALIFICATIONS_MAX} qualifications.`;
      if (q.some((x) => chars(x) > QUALIFICATION_MAX)) return `Keep each qualification under ${QUALIFICATION_MAX} characters.`;
      if (!d.council) return "Pick the council or body you are registered with.";
      const r = d.registration.trim();
      if (chars(r) < REGISTRATION_MIN || chars(r) > REGISTRATION_MAX || !/^[A-Za-z0-9][A-Za-z0-9 ./-]*$/.test(r)) return `Enter your registration number: ${REGISTRATION_MIN} to ${REGISTRATION_MAX} letters, digits, spaces, dots, dashes or slashes.`;
      return "";
    }
    case "areas":
      return !d.areas.length ? "Pick at least one area." : d.areas.length > AREAS_MAX ? `Pick up to ${AREAS_MAX} areas.` : "";
    case "about": {
      const bio = chars(d.bio.trim());
      if (bio < BIO_MIN) return `Write at least ${BIO_MIN} characters about how you work.`;
      if (bio > BIO_MAX) return `Keep it to ${BIO_MAX} characters.`;
      return d.languages.length ? "" : "Pick at least one language you work in.";
    }
    case "send":
      return d.declared ? "" : "Tick the box to send your application.";
    default:
      return "";
  }
}

/** The first screen that still needs something, or null when the application is complete. */
export function firstProblem(d: ProDraft): { step: ProStep; message: string } | null {
  for (const step of PRO_STEPS) {
    const message = proStepProblem(step, d);
    if (message) return { step, message };
  }
  return null;
}

/** Only what a person fills in. Status, role, rating, price and timestamps are the server's. Documents stay empty until uploads open. */
export const buildProfessionalApplication = (d: ProDraft): ApplyBody => ({
  title: finalTitle(d),
  specialization: d.areas,
  bio: d.bio.trim(),
  qualifications: cleanQualifications(d),
  experience_years: Number(d.years),
  verification_document_paths: [],
  applicant_type: "therapist",
  display_name: d.name.trim(),
  languages: d.languages,
  registration_number: registrationNumber(d),
  additional_data: { mood: null, prompts: [] },
});

/** The companion application body, including its display details. */
export const buildCompanionApplication = (d: Draft): ApplyBody => ({
  ...buildApplication(d),
  applicant_type: "companion",
  display_name: d.name.trim(),
  languages: d.languages,
  registration_number: null,
  additional_data: {
    mood: d.vibe || null,
    prompts: d.prompts.filter(([q, a]) => q && a.trim()).slice(0, 2).map(([question, answer]) => ({ question, answer: answer.trim() })),
  },
});

/** The screen to show: the one asked for, unless an earlier one still needs an answer. An unknown or missing step is the first. */
export function resolveProStep(wanted: string, d: ProDraft): ProStep {
  const at = PRO_STEPS.indexOf(wanted as ProStep);
  if (at < 0) return PRO_STEPS[0];
  return PRO_STEPS.slice(0, at).find((step) => proStepProblem(step, d)) ?? PRO_STEPS[at];
}
