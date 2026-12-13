import { getApp, getApps, initializeApp } from "firebase/app";
import {
  getAuth,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
  type User,
} from "firebase/auth";

let confirmation: ConfirmationResult | null = null;
let verifier: RecaptchaVerifier | null = null;

function webConfig() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;
  return apiKey && authDomain && projectId && appId
    ? { apiKey, authDomain, projectId, appId }
    : null;
}

function firebaseAuth() {
  if (typeof window === "undefined") {
    throw new Error("Firebase authentication is only available in a browser.");
  }
  if (getApps().length) return getAuth(getApp());
  const config = webConfig();
  if (!config) {
    throw new Error(
      "Firebase web configuration is missing. Set NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, NEXT_PUBLIC_FIREBASE_PROJECT_ID, and NEXT_PUBLIC_FIREBASE_APP_ID in frontend/.env.local, then restart Next.js.",
    );
  }
  return getAuth(initializeApp(config));
}

export async function sendPhoneCode(phone: string, recaptchaContainerId: string) {
  const auth = firebaseAuth();
  verifier?.clear();
  verifier = new RecaptchaVerifier(auth, recaptchaContainerId, { size: "invisible" });
  confirmation = await signInWithPhoneNumber(auth, `+91${phone}`, verifier);
}

export async function verifyPhoneCode(code: string): Promise<User> {
  if (!confirmation) throw new Error("Request a new verification code first.");
  const result = await confirmation.confirm(code);
  confirmation = null;
  verifier?.clear();
  verifier = null;
  return result.user;
}

export async function firebaseIdToken(forceRefresh = false): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (getApps().length === 0 && !webConfig()) return null;
  const auth = firebaseAuth();
  await auth.authStateReady();
  return auth.currentUser ? auth.currentUser.getIdToken(forceRefresh) : null;
}

export async function signOutFirebase() {
  confirmation = null;
  verifier?.clear();
  verifier = null;
  if (typeof window === "undefined" || (getApps().length === 0 && !webConfig())) return;
  await signOut(firebaseAuth());
}
