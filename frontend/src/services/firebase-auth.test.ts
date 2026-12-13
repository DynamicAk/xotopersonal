import assert from "node:assert/strict";
import { test } from "node:test";
import { firebaseIdToken, sendPhoneCode, signOutFirebase } from "./firebase-auth.ts";

test("missing web configuration does not break token checks or local sign-out", async () => {
  const keys = [
    "NEXT_PUBLIC_FIREBASE_API_KEY",
    "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
    "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
    "NEXT_PUBLIC_FIREBASE_APP_ID",
  ] as const;
  const previous = keys.map((key) => process.env[key]);
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");

  keys.forEach((key) => { process.env[key] = ""; });
  Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
  try {
    assert.equal(await firebaseIdToken(), null);
    await assert.doesNotReject(signOutFirebase());
    await assert.rejects(
      sendPhoneCode("9876543210", "firebase-recaptcha"),
      /NEXT_PUBLIC_FIREBASE_API_KEY.*frontend\/.env\.local/,
    );
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
    if (windowDescriptor) Object.defineProperty(globalThis, "window", windowDescriptor);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
