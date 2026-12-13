import type { Door } from "./backend.ts";
import { NAME_MAX, restore } from "./onboarding.ts";
import { read, write } from "./storage.ts";

const ROLE_LABEL: Record<Door, string> = { member: "Member", companion: "Companion", therapist: "Professional", admin: "Admin" };
export const roleLabel = (door: Door) => ROLE_LABEL[door];

/** The letter in the avatar: the name's first character, else "X". */
export const initialOf = (name: string) => [...name.trim()][0]?.toUpperCase() ?? "X";

/** Why a display name cannot be saved yet, in words. Empty when it can. Same rule as the onboarding name step. */
export const nameProblem = (name: string) => {
  const n = name.trim().length;
  return n < 2 ? "Use at least 2 characters." : n > NAME_MAX ? `Use at most ${NAME_MAX} characters.` : "";
};

export const without = (list: string[], id: string) => list.filter((x) => x !== id);

// shortcut: writes the "blocked" list that services/companions.ts reads, because that file is the teammate's and has no unblock; move this there when they add one.
export const unblock = (id: string) => write("blocked", without(read<string[]>("blocked", []), id));

type Store = { length: number; key(i: number): string | null; removeItem(k: string): void };

/** Removes every `xoto.*` key. Collect first: removing while counting would skip keys. */
export function clearStore(store: Store) {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith("xoto.")) keys.push(k);
  }
  keys.forEach((k) => store.removeItem(k));
}

/** Everything Xoto keeps on this device: local answers and wallet, and the paused chat, deck place and armed start that live only for the tab. */
export function clearDevice() {
  clearStore(window.localStorage);
  clearStore(window.sessionStorage);
}

/** The display name members chose; kept with the rest of the onboarding answers. */
export const saveName = (name: string) => write("onboarding", { ...restore(read("onboarding", {})), name: name.trim() });
