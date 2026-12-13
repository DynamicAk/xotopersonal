// A professional's own rates. Names follow `professional_profiles` in backend/schema.json V7; every amount is integer paise.
import type { PricingBody, PricingFields } from "./backend.ts";

export type PricingModel = "per_minute" | "fixed_price";
export interface Rate { on: boolean; rupees: string }
export interface PricingDraft { model: PricingModel; audio: Rate; video: Rate }

export const EMPTY_PRICING: PricingDraft = { model: "per_minute", audio: { on: false, rupees: "" }, video: { on: false, rupees: "" } };

// The editor uses whole rupees and stores them as integer paise.
export const RUPEES_MIN = 1;
export const RUPEES_MAX = 50000;

const MODES = [["audio", "Voice"], ["video", "Video"]] as const;
const whole = /^\d{1,6}$/;

/** What is still wrong, in words. Empty when the rates can be saved. */
export function pricingProblem(d: PricingDraft): string {
  if (!d.audio.on && !d.video.on) return "Turn on at least one way to take sessions.";
  for (const [mode, name] of MODES) {
    const rate = d[mode];
    const n = Number(rate.rupees.trim());
    if (rate.on && (!whole.test(rate.rupees.trim()) || n < RUPEES_MIN || n > RUPEES_MAX)) return `${name}: enter a whole number of rupees, ${RUPEES_MIN} to ${RUPEES_MAX.toLocaleString("en-IN")}.`;
  }
  return "";
}

/** The PATCH body: the model, both switches, and the prices of the chosen model only. Whole rupees times 100, so never a float. */
export function pricingBody(d: PricingDraft): PricingBody {
  const suffix = d.model === "per_minute" ? "price_per_minute" : "fixed_price";
  const price = (r: Rate) => (r.on ? Number(r.rupees.trim()) * 100 : null);
  return {
    pricing_model: d.model,
    audio_call_enabled: d.audio.on,
    video_call_enabled: d.video.on,
    [`audio_${suffix}`]: price(d.audio),
    [`video_${suffix}`]: price(d.video),
  } as PricingBody;
}

/** The editor's starting point: what the server holds for this profile. */
export function pricingFrom(p: PricingFields): PricingDraft {
  const model: PricingModel = p.pricing_model === "fixed_price" ? "fixed_price" : "per_minute";
  const rate = (on: boolean | undefined, paise: number | null | undefined): Rate => ({ on: on === true, rupees: on === true && typeof paise === "number" ? String(paise / 100) : "" });
  const per = model === "per_minute";
  return {
    model,
    audio: rate(p.audio_call_enabled, per ? p.audio_price_per_minute : p.audio_fixed_price),
    video: rate(p.video_call_enabled, per ? p.video_price_per_minute : p.video_fixed_price),
  };
}

/** True only when the server's own answer shows every value that was sent. */
export function pricingKept(sent: PricingBody, stored: PricingFields): boolean {
  const have = stored as Record<string, unknown>;
  return Object.entries(sent).every(([key, value]) => (value ?? null) === (have[key] ?? null));
}
