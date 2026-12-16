import { read, remove, write } from "./storage.ts";
import { onIdTokenChanged, signOut as firebaseSignOut, type User as FirebaseUser } from "firebase/auth";
import { demoAuth, firebaseAuth } from "./firebase.ts";
import { ApiError, backend, doorFor, type Door } from "./backend.ts";
import { disconnectProfessionalPresence } from "./presence.ts";

export interface User {
  phone: string;
  uid?: string;
  email?: string;
  door?: Door;
  profileSetupRequired?: boolean;
  role: "client" | "pro" | "companion";
  chatUserId?: string;
  companionId?: string | null;
}

type ChatAccountIdentity = {
  id: string;
  role: User["role"];
  companion_id: string | null;
};

/** Test professional account. */
export const PRO_PHONE = "9000000001";

let realUser: User | null = null;
let ready = demoAuth;
let started = false;
let version = 0;
let pending: { identity: FirebaseUser; promise: Promise<User> } | undefined;
let accountError = "";
const listeners = new Set<() => void>();
function publish() { version += 1; listeners.forEach((fn) => fn()); }
export const authVersion = () => version;
export const authReady = () => ready;
export const authError = () => accountError;
export const getUser = () => demoAuth ? read<User | null>("user", null) : realUser;

export function signIn(phone: string, account?: ChatAccountIdentity) {
  if (!demoAuth) throw new Error("Demo authentication is disabled.");
  write("user", {
    phone,
    role: account?.role ?? (phone === PRO_PHONE ? "pro" : "client"),
    ...(account ? { chatUserId: account.id, companionId: account.companion_id } : {}),
  } satisfies User);
  publish();
}

function clearLocalIdentity() {
  for (const key of ["user", "onboarding", "application", "adult"]) remove(key);
}

/** The first request after a page load can drop once; retry twice before it becomes the "Can’t reach Xoto" screen. */
async function retryDropped<T>(run: () => Promise<T>): Promise<T> {
  for (let wait = 400; ; wait *= 3) {
    try { return await run(); }
    catch (e) {
      if (!(e instanceof ApiError && e.status === 503) || wait > 1200) throw e;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

export async function completeFirebaseLogin(identity: FirebaseUser): Promise<User> {
  if (!identity.emailVerified) throw new Error("Verify your email before signing in.");
  if (pending?.identity === identity) return pending.promise;
  const promise = (async () => {
    const me = await retryDropped(() => backend.initializeUser());
    const profile = me.role === "professional" ? await retryDropped(() => backend.getMyProfile()) : null;
    if (me.uid !== identity.uid || firebaseAuth().currentUser !== identity) throw new Error("Your sign-in changed. Try again.");
    const door = doorFor(me, profile);
    const user: User = { uid: me.uid, chatUserId: me.uid, email: identity.email ?? undefined, phone: identity.phoneNumber ?? "", door,
      profileSetupRequired: me.profile_setup_required,
      role: door === "therapist" ? "pro" : door === "companion" ? "companion" : "client" };
    realUser = user;
    accountError = "";
    ready = true;
    publish();
    return user;
  })();
  pending = { identity, promise };
  if (!realUser && accountError) {
    accountError = "";
    ready = false;
    publish();
  }
  try { return await promise; }
  catch (error) {
    if (firebaseAuth().currentUser === identity) {
      realUser = null;
      accountError = error instanceof ApiError ? error.message : "Your Firebase sign-in could not be checked. Try again.";
      ready = true;
      publish();
    }
    throw error;
  }
  finally { if (pending?.promise === promise) pending = undefined; }
}

export function syncVerifiedDoor(uid: string, door: Door) {
  if (realUser?.uid !== uid || demoAuth || realUser.door === door) return;
  realUser = { ...realUser, door, role: door === "therapist" ? "pro" : door === "companion" ? "companion" : "client" };
  publish();
}

export function finishProfileSetup(uid: string) {
  if (realUser?.uid !== uid || !realUser.profileSetupRequired) return;
  realUser = { ...realUser, profileSetupRequired: false };
  publish();
}

export async function retryAccount() {
  const identity = firebaseAuth().currentUser;
  if (identity?.emailVerified) await completeFirebaseLogin(identity);
}

function startAuthObserver() {
  if (started || demoAuth || typeof window === "undefined") return;
  started = true;
  try {
    onIdTokenChanged(firebaseAuth(), (identity) => {
      if (!identity || !identity.emailVerified) {
        realUser = null;
        accountError = "";
        ready = true;
        publish();
        return;
      }
      if (realUser && realUser.uid !== identity.uid) {
        clearLocalIdentity();
        realUser = null;
        ready = false;
        publish();
      }
      void completeFirebaseLogin(identity).catch(() => {});
    });
    window.addEventListener("focus", () => { void retryAccount().catch(() => {}); });
  } catch (error) {
    accountError = error instanceof Error ? error.message : "Firebase sign-in is unavailable.";
    ready = true;
    publish();
  }
}

export function subscribeAuth(fn: () => void) {
  listeners.add(fn);
  startAuthObserver();
  return () => { listeners.delete(fn); };
}

export async function signOut() {
  if (!demoAuth) {
    await disconnectProfessionalPresence();
    await firebaseSignOut(firebaseAuth());
  }
  realUser = null;
  accountError = "";
  clearLocalIdentity();
  ready = true;
  publish();
}

/** Only same-site paths, so ?next= can't send people elsewhere. */
export const safeNext = (next: string | null, fallback: string) =>
  next && /^\/(?![/\\])/.test(next) && !/[\t\r\n]/.test(next) ? next : fallback;
