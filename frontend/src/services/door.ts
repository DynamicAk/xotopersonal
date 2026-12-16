import { backend, type Door, doorFor, type ProfessionalProfile } from "./backend.ts";
import { getApplication, memberLanding } from "./onboarding.ts";
import { demoAuth } from "./firebase.ts";
import { getUser, syncVerifiedDoor } from "./user.ts";

/** The demo's answer, from the saved session: a professional number, a companion account on the chat server, or someone who applied. */
export const demoDoor = (role: string | undefined, applied: boolean): Door =>
  role === "pro" ? "therapist" : role === "companion" || applied ? "companion" : "member";

/** Which home this account belongs to. With a signed-in session the backend decides; in the demo the number and the saved application do. */
export async function accountDestination(): Promise<{ uid?: string; door: Door; professional: ProfessionalProfile | null }> {
  if (await backend.hasToken()) {
    const me = await backend.getMe();
    const profile = me.role === "professional" ? await backend.getMyProfile() : null;
    if (getUser()?.uid !== me.uid) throw new Error("Your sign-in changed. Try again.");
    const door = doorFor(me, profile);
    syncVerifiedDoor(me.uid, door);
    return { uid: me.uid, door, professional: profile };
  }
  if (!demoAuth) throw new Error("Sign in to continue.");
  return { door: demoDoor(getUser()?.role, !!getApplication()), professional: null };
}

export async function whereTo(): Promise<Door> {
  return (await accountDestination()).door;
}

const THERAPIST_PAGES = /^\/(therapy\/pro|account|support)([/?#]|$)/;
const COMPANION_PAGES = /^\/(companion|account|support)([/?#]|$)/;

const ADMIN_PAGES = /^\/(admin|support)([/?#]|$)/;
const STAFF_WORKSPACES = /^\/(admin|therapy\/pro|companion)(\/|$)/;

/** The page each kind of account starts on. A deliberate link only counts for the pages that account may use. */
export function homeFor(door: Door, next: string | null): string {
  const target = memberLanding(next);
  const path = new URL(target, "http://localhost").pathname;
  if (door === "admin") return ADMIN_PAGES.test(path) ? target : "/admin";
  if (door === "therapist") return THERAPIST_PAGES.test(path) ? target : "/therapy/pro";
  if (door === "companion") return COMPANION_PAGES.test(path) ? target : "/companion";
  return STAFF_WORKSPACES.test(path) ? "/therapy/home" : target;
}

// Browsing, booking and the deck. A companion still needs /friends/chat/*: that is where they answer.
const MEMBER_PAGES = /^\/(people|friends$|therapy\/(home|sessions|match|request\/|session\/|p\/))/;

/** Whether this kind of account has no business on this page. */
export const blockedFor = (path: string, door: Door) => door !== "member" && (MEMBER_PAGES.test(path) || (door === "therapist" && path.startsWith("/friends/")));
