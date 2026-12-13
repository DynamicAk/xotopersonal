import { UserRound, WifiOff } from "lucide-react";
import Image from "next/image";
import { ViewTransition } from "react";
import { PHOTOS } from "@/content/photos";
import { initials } from "@/services/initials";

export const cta =
  "flex min-h-13 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-bold text-primary-foreground disabled:bg-muted disabled:text-muted-foreground forced-colors:border forced-colors:border-[ButtonText]";
export const ghost =
  "flex min-h-13 w-full items-center justify-center gap-2 rounded-full border border-input px-6 text-base font-bold disabled:border-border disabled:bg-muted disabled:text-muted-foreground";
export const textLink = "inline-flex min-h-11 items-center text-sm font-bold text-primary underline underline-offset-4";
export const card = "rounded-2xl border border-border bg-card p-4";
/** A white card on the companion side's yellow room. */
export const roomCard = "rounded-3xl border-2 border-pop-ink bg-white p-4";
export const page = "mx-auto w-full max-w-xl flex-1 space-y-4 px-4 py-5";

/** The wordmark's two discs, circling each other in the middle of the screen. Reduced motion: they only breathe. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <p role="status" className="flex flex-1 flex-col items-center justify-center gap-5 py-16 text-muted-foreground">
      <span aria-hidden className="flex gap-2 motion-safe:animate-[spin_1.1s_linear_infinite] motion-reduce:animate-pulse">
        <span className="size-5 rounded-full bg-pop-sky" />
        <span className="size-5 rounded-full bg-pop-tangerine" />
      </span>
      {label}
    </p>
  );
}

export function Offline({ online }: { online: boolean }) {
  if (online) return null;
  return (
    <p role="status" className="flex items-center gap-2 rounded-xl bg-muted px-4 py-3 text-sm font-bold">
      <WifiOff aria-hidden className="size-4 shrink-0" />
      You’re offline. Reconnect to continue.
    </p>
  );
}

export function Empty({ title, children, as: Heading = "h2" }: { title: string; children?: React.ReactNode; as?: "h1" | "h2" }) {
  return (
    <div className="space-y-3 py-10 text-center">
      <Heading className="text-lg font-semibold">{title}</Heading>
      {children}
    </div>
  );
}

/** An on/off switch with a 44 px target. The words beside it say the state; `label` names it for assistive tech. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={onChange} className="group relative h-11 w-14 shrink-0 disabled:opacity-60">
      {/* The off track is the field-edge grey, so the control is visible against white (3:1). */}
      <span aria-hidden className="absolute inset-x-0 top-1.5 h-8 rounded-full border border-transparent bg-input transition-colors group-aria-checked:bg-primary forced-colors:border-[ButtonText]" />
      <span aria-hidden className="absolute top-2.5 left-1 size-6 rounded-full bg-white shadow transition-transform duration-200 ease-out group-aria-checked:translate-x-6 motion-reduce:transition-none forced-colors:bg-[ButtonText]" />
    </button>
  );
}

/** Pass as `ref` to hand focus to what replaced a button that is gone. */
export const focusOnMount = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

const showAndFocus = (el: HTMLElement | null) => el?.focus();

/** The outcome of an action: shown, and given focus so a keyboard or screen reader user hears it. Key it by its words. */
export function Said({ children }: { children: React.ReactNode }) {
  return <p ref={showAndFocus} role="status" tabIndex={-1} className="rounded-xl bg-muted px-4 py-3 text-sm font-bold">{children}</p>;
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
/** A person's photo. The name is always written beside it, so the image itself is decorative. */
export function Avatar({ id, name, className = "size-12", morph = false }: { id: string; name?: string; className?: string; morph?: boolean }) {
  if (!Object.hasOwn(PHOTOS, id)) {
    const letters = name && initials(name);
    if (letters) return <span aria-hidden className={`grid shrink-0 place-items-center rounded-xl bg-pop-tangerine/30 font-bold text-pop-ink ${className}`}>{letters}</span>;
    return <span aria-hidden className={`grid shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground ${className}`}><UserRound className="size-1/2" /></span>;
  }
  const image = <Image src={PHOTOS[id]} alt="" width={96} height={96} unoptimized className={`shrink-0 rounded-xl bg-muted object-cover ${className}`} />;
  // Only one element per page may carry a given name, so morphing is opt-in.
  return morph ? <ViewTransition name={`face-${id}`} share="morph" default="none">{image}</ViewTransition> : image;
}
