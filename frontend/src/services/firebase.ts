import { getApps, initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";

// Demo is explicitly opt-in and never available in a production build.
export const demoAuth = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_XOTO_DEMO_AUTH === "1";
let instance: ReturnType<typeof getAuth> | undefined;

export function firebaseAuth() {
  if (typeof window === "undefined") throw new Error("Firebase authentication requires a browser.");
  if (instance) return instance;
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) {
    throw new Error(
      "Firebase web configuration is missing. Set NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, NEXT_PUBLIC_FIREBASE_PROJECT_ID, and NEXT_PUBLIC_FIREBASE_APP_ID in frontend/.env.local, then restart Next.js.",
    );
  }
  const existing = getApps().find((a) => a.name === "xoto-web");
  const auth = getAuth(existing ?? initializeApp(config, "xoto-web"));
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL;
  if (emulator && process.env.NODE_ENV !== "production" && !auth.emulatorConfig) {
    const url = new URL(emulator);
    if (!config.projectId.startsWith("demo-") || url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)) {
      throw new Error("Use a demo Firebase project and a local Auth emulator URL.");
    }
    connectAuthEmulator(auth, emulator);
  }
  instance = auth;
  return auth;
}

export async function firebaseIdToken(forceRefresh = false): Promise<string | null> {
  if (typeof window === "undefined" || demoAuth) return null;
  const auth = firebaseAuth();
  await auth.authStateReady();
  return auth.currentUser?.emailVerified ? auth.currentUser.getIdToken(forceRefresh) : null;
}
