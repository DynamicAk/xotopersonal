// Lists and words for applying as a professional or a companion.

export const PRO_TITLES = ["Counselling psychologist", "Clinical psychologist", "Psychiatrist", "Psychotherapist", "Other"];

/** Only some counsellors hold an RCI or medical council number; the rest belong to an association, so that is accepted too. */
export const COUNCILS = [
  { id: "rci", short: "RCI", label: "Rehabilitation Council of India (RCI)" },
  { id: "nmc", short: "NMC", label: "National Medical Commission (NMC)" },
  { id: "state", short: "State council", label: "A state medical or mental health council" },
  { id: "other", short: "Association", label: "A professional association" },
] as const;
export type CouncilId = (typeof COUNCILS)[number]["id"];

/**
 * What a professional helps with, in a professional's words. The first six are stored as the member-side concern ids
 * (see content/concerns.ts), so members who filter by "I can't sleep" find them. The rest are stored as written.
 */
export const AREAS: { value: string; label: string }[] = [
  { value: "sleep", label: "Sleep" },
  { value: "worry", label: "Anxiety and worry" },
  { value: "low", label: "Low mood" },
  { value: "work", label: "Work and study stress" },
  { value: "relationships", label: "Relationships" },
  { value: "grief", label: "Grief and loss" },
  { value: "Trauma", label: "Trauma" },
  { value: "Family and parenting", label: "Family and parenting" },
  { value: "Teens and young adults", label: "Teens and young adults" },
  { value: "Addiction", label: "Addiction" },
  { value: "Anger", label: "Anger" },
  { value: "Self-esteem", label: "Self-esteem" },
  { value: "Life changes", label: "Life changes" },
];

export const DOCUMENTS = ["Your registration certificate", "Your highest degree certificate", "A government photo ID"];

/** The rejection reason is the admin's own note and may be internal. Show it only once the backend team confirms applicants may see it. */
export const SHOW_REVIEW_REASON = false;

export const PRO_NEXT = [
  "The Xoto team checks your registration and qualifications.",
  "They may ask you for your documents.",
  "Once you are approved, your workspace opens on this same account.",
];

/** Until the backend says which kind of application this is, say only what is true of both. */
export const GENERIC_NEXT = [
  "The Xoto team reviews your application.",
  "They may ask you for documents.",
  "Once you are approved, the right home opens on this same account.",
];

/** One line per screen of the professional form: the title and the sentence under it. */
export const PRO_COPY = {
  practice: ["Your practice", "How clients will see you."],
  credentials: ["Your qualifications", "Your degrees and training, most recent first."],
  areas: ["What do you help with?", "Pick up to 8. Clients search by these."],
  about: ["About you", "Plain words, in your own voice. This goes on your profile."],
  documents: ["Your documents", "Keep these ready. The Xoto team will ask for them during review."],
  send: ["Check and send", "Read it through once. You can change anything before you send."],
} as const;

/** The companion form's screens. Same questions as always; only the words around them live here. */
export const COMPANION_COPY = {
  name: ["What should people call you?", "Not your legal name. Your real name is never shown."],
  vibe: ["What kind of chat are you best at?", "Pick the closest one."],
  about: ["Tell people about you", "Short and honest works best."],
  prompts: ["Two prompts, in your words", "These sit on your card."],
  topics: ["What do you talk about?", "Pick your topics and the languages you text in."],
  preview: ["This is your card", "Exactly as people will see it."],
} as const;
