import { backend, type CallMode, type DirectoryProfile } from "./backend.ts";
import type { Mode, Professional } from "./types.ts";

// Synthetic people only. Registration numbers are demo placeholders, not real RCI/NMC entries.
export const PROFESSIONALS: Professional[] = [
  { id: "p1", name: "Dr. Meera Nair", qualification: "M.Phil Clinical Psychology", registration: "RCI DEMO-0142", languages: ["English", "Hindi", "Malayalam"], concerns: ["sleep", "worry", "low"], modes: ["voice", "video"], priceInr: 900, blockMinutes: 50, availableNow: true },
  { id: "p2", name: "Arjun Deshmukh", qualification: "MA Counselling Psychology", registration: "RCI DEMO-0377", languages: ["English", "Hindi", "Marathi"], concerns: ["work", "worry", "relationships"], modes: ["voice", "video"], priceInr: 700, blockMinutes: 50, availableNow: true },
  { id: "p3", name: "Dr. Farah Siddiqui", qualification: "MD Psychiatry", registration: "NMC DEMO-2210", languages: ["English", "Hindi", "Urdu"], concerns: ["sleep", "low"], modes: ["video"], priceInr: 1400, blockMinutes: 50, availableNow: true },
  { id: "p4", name: "Kavya Raman", qualification: "M.Sc Clinical Psychology", registration: "RCI DEMO-0518", languages: ["English", "Tamil"], concerns: ["low", "grief", "relationships"], modes: ["voice", "video"], priceInr: 800, blockMinutes: 50, availableNow: true },
  { id: "p5", name: "Imran Sheikh", qualification: "MA Counselling Psychology", registration: "RCI DEMO-0621", languages: ["English", "Hindi"], concerns: ["work", "grief"], modes: ["voice"], priceInr: 650, blockMinutes: 50, availableNow: false, nextSlot: "Today, 6:30 pm" },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mock of the professionals + presence contract. Pass { fail: true } to rehearse the error state. */
export async function listProfessionals({ fail = false } = {}): Promise<Professional[]> {
  await wait(700);
  if (fail) throw new Error("Could not load professionals");
  // Stable order: available now first, then by id. Never shuffle.
  return [...PROFESSIONALS].sort((a, b) => Number(b.availableNow) - Number(a.availableNow) || a.id.localeCompare(b.id));
}

export async function getProfessional(id: string): Promise<Professional | undefined> {
  return PROFESSIONALS.find((p) => p.id === id);
}

export interface DirectoryProfessional extends Pick<Professional, "id" | "name" | "qualification" | "registration" | "languages" | "concerns" | "modes"> {
  photoFileId?: string | null;
  bio: string;
  availableNow: false;
  prices: string[];
  bookableModes: CallMode[];
}

export function directoryProfessional(profile: DirectoryProfile): DirectoryProfessional {
  const modes: Mode[] = [];
  const prices: string[] = [];
  const bookableModes: CallMode[] = [];
  const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  for (const [mode, enabled, label] of [["audio", profile.audio_call_enabled, "Voice"], ["video", profile.video_call_enabled, "Video"]] as const) {
    if (!enabled) continue;
    modes.push(mode === "audio" ? "voice" : "video");
    const rate = profile.rates[mode];
    if (rate) {
      prices.push(`${label} ${currency.format(rate.amount_paise / 100)}${rate.model === "per_minute" ? "/min" : " fixed"}`);
      bookableModes.push(mode);
    }
  }
  return {
    id: profile.professional_id,
    ...(profile.photo_file_id ? { photoFileId: profile.photo_file_id } : {}),
    name: profile.display_name?.trim() || profile.title?.trim() || "Professional",
    qualification: profile.qualifications?.filter(Boolean).join(", ") || profile.title || "",
    registration: profile.registration_number ?? "",
    languages: profile.languages,
    concerns: profile.specialization ?? [],
    modes,
    bio: profile.bio ?? "",
    prices,
    bookableModes,
    availableNow: false,
  };
}

export async function listDirectoryProfessionals(): Promise<DirectoryProfessional[]> {
  const result: DirectoryProfessional[] = [];
  let cursor: string | undefined;
  do {
    const page = await backend.listDirectoryProfiles(cursor);
    result.push(...page.items.map(directoryProfessional));
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  return result;
}

export async function getDirectoryProfessional(id: string): Promise<DirectoryProfessional> {
  return directoryProfessional(await backend.getDirectoryProfile(id));
}

export interface Filters {
  query: string;
  concerns: string[];
  languages: string[];
  modes: Mode[];
  availableNow: boolean;
}

export const NO_FILTERS: Filters = { query: "", concerns: [], languages: [], modes: [], availableNow: false };

/** Any match within a group, every group must match. Keeps the incoming order. */
export function filterProfessionals<T extends Pick<Professional, "name" | "qualification" | "languages" | "concerns" | "modes" | "availableNow">>(list: T[], f: Filters): T[] {
  const query = f.query.trim().toLowerCase();
  const any = (wanted: string[], has: string[]) => wanted.length === 0 || wanted.some((w) => has.some((value) => value.toLowerCase() === w.toLowerCase()));
  return list.filter(
    (p) =>
      (!query || [p.name, p.qualification, ...p.languages].join(" ").toLowerCase().includes(query)) &&
      any(f.concerns, p.concerns) &&
      any(f.languages, p.languages) &&
      any(f.modes, p.modes) &&
      (!f.availableNow || p.availableNow),
  );
}
