import { GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut, type User } from "firebase/auth";
import { firebaseAuth } from "./firebase.ts";

// Legacy demo helpers: only called in explicitly enabled development demo mode.
export const DEMO_CODE = "123456";

/** Returns the 10-digit Indian mobile number, or null if the input isn't one. */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "").replace(/^(\+91|91(?=\d{10}$)|0)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 9999999999 rehearses the busy (rate limited) state. */
export async function requestOtp(phone: string): Promise<void> {
  await wait(700);
  if (phone === "9999999999") throw new Error("Too many codes requested. Wait a few minutes, then try again.");
}

export async function verifyOtp(phone: string, code: string): Promise<void> {
  await wait(700);
  if (code !== DEMO_CODE) throw new Error("That code didn't match. Check the SMS and try again.");
}


export async function googleLogin() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return (await signInWithPopup(firebaseAuth(), provider)).user;
}
export async function emailLogin(email: string, password: string) {
  return (await signInWithEmailAndPassword(firebaseAuth(), email.trim(), password)).user;
}
export async function registerEmail(email: string, password: string) {
  return (await createUserWithEmailAndPassword(firebaseAuth(), email.trim(), password)).user;
}
export async function verifyEmailAndLeave(user: User) {
  try { await sendEmailVerification(user); }
  finally { await signOut(firebaseAuth()); }
}
export async function resetPassword(email: string) {
  await sendPasswordResetEmail(firebaseAuth(), email.trim());
}
export function authMessage(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : "";
  switch (code) {
    case "auth/invalid-credential": case "auth/wrong-password": case "auth/user-not-found": return "Email or password is incorrect.";
    case "auth/email-already-in-use": return "Unable to register. Try signing in or resetting your password.";
    case "auth/weak-password": return "Choose a stronger password.";
    case "auth/invalid-email": return "Enter a valid email address.";
    case "auth/popup-closed-by-user": return "Google sign-in was cancelled.";
    case "auth/popup-blocked": return "Allow pop-ups for this website and try again.";
    case "auth/account-exists-with-different-credential": return "Sign in with your existing account method first.";
    case "auth/too-many-requests": return "Too many attempts. Try again later.";
    case "auth/network-request-failed": return "Check your internet connection and try again.";
    case "auth/operation-not-allowed": return "This sign-in provider is not enabled in Firebase.";
    case "auth/unauthorized-domain": return "This website is not an authorized Firebase domain.";
    default: return error instanceof Error && !code ? error.message : "Sign-in failed. Please try again.";
  }
}
