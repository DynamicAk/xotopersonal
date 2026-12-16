// Which tabs a screen carries, and which of them it belongs to.

import type { Door } from "./backend.ts";

export type World = "member" | "pro" | "companion";

// A call, signing up and the admin panel stand on their own.
const BARE = /^\/(therapy\/voice\/|therapy\/session\/[^/]+$|therapy\/pro\/session\/|welcome$|profile\/setup$|account\/apply(\/|$)|admin(\/|$))/;

// First match wins. A chat is "Friends" to the member who asked and "Chats" to the companion who answers.
const CURRENT: Record<World, [string, RegExp][]> = {
  member: [
    ["/therapy/home", /^\/therapy\/home$/],
    ["/people", /^\/(people|therapy\/(p|request)\/|therapy\/match)/],
    ["/friends", /^\/friends(\/|$)/],
    ["/therapy/sessions", /^\/therapy\/(sessions|session\/)/],
    ["/therapy/me", /^\/(therapy\/me|account)$/],
  ],
  pro: [
    ["/therapy/pro/sessions", /^\/therapy\/pro\/sessions/],
    ["/therapy/pro/profile", /^\/therapy\/pro\/profile/],
    ["/therapy/pro/account", /^\/(therapy\/pro\/account|account)$/],
    ["/therapy/pro", /^\/therapy\/pro$/],
  ],
  companion: [
    ["/companion/chats", /^\/(companion\/chats|friends\/chat\/)/],
    ["/companion/profile", /^\/companion\/profile/],
    ["/companion", /^\/companion$/],
    ["/account", /^\/account$/],
  ],
};

const WORLD: Record<Door, World | null> = { member: "member", therapist: "pro", companion: "companion", admin: null };

/** Null when the screen has no tabs. A null door means the account is not known yet: the address decides. */
export function navFor(path: string, door: Door | null): { world: World; current: string | null } | null {
  if (BARE.test(path)) return null;
  const guess: World | null =
    path === "/account" || path.startsWith("/friends/chat/conversation/") ? null
    : path.startsWith("/therapy/pro") ? "pro"
    : path.startsWith("/companion") ? "companion"
    : "member";
  const world = door ? WORLD[door] : guess;
  if (!world) return null;
  return { world, current: CURRENT[world].find(([, match]) => match.test(path))?.[0] ?? null };
}
