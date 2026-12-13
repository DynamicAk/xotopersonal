// What the call screen works out from raw signals.

/** Above this a person counts as talking. */
export const TALKING = 0.15;

/** A microphone's 0 to 1 level, with room noise dropped and ordinary speech lifted. */
export const loudness = (raw: number) => (raw < 0.05 ? 0 : Math.min(1, raw * 1.6));

/** One frame toward the new level: quick to swell, slower to settle. */
export const follow = (current: number, target: number) => current + (target - current) * (target > current ? 0.4 : 0.12);

export function callTime(minutes: number): string {
  if (minutes < 1) return "Under a minute";
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
}

/** Agora grades a link 1 (best) to 6 (down); 0 means it does not know yet. */
export const weakNetwork = (uplink: number, downlink: number) => Math.max(uplink, downlink) >= 4;

type Point = { x: number; y: number };

/** Where a released self-view belongs, from where it is and where it is heading (px per second). */
export function cornerFor(at: Point, velocity: Point, stage: { width: number; height: number }) {
  const glide = 0.1; // seconds of travel left in a flick
  return { left: at.x + velocity.x * glide < stage.width / 2, top: at.y + velocity.y * glide < stage.height / 2 };
}
