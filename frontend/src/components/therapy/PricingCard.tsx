"use client";

import { useId, useRef, useState } from "react";
import { Chip } from "@/components/onboarding/ui";
import { cta, Offline, rupees, Switch } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";
import { backend, type ProfessionalProfile } from "@/services/backend";
import { type PricingDraft, type PricingModel, pricingBody, pricingFrom, pricingKept, pricingProblem, RUPEES_MAX } from "@/services/pricing";

const field = "h-13 w-full rounded-xl border border-input bg-background px-4 py-3 text-base font-semibold tabular-nums disabled:opacity-60";
const MODES = [["audio", "Voice sessions"], ["video", "Video sessions"]] as const;

type State = "idle" | "saving" | "saved" | "dropped";

/** A professional sets their own rates. "Saved" is only said when the server's own answer shows them. */
export function PricingCard({ profile, editable }: { profile: ProfessionalProfile; editable: boolean }) {
  const online = useOnline();
  const id = useId();
  const [kept, setKept] = useState<PricingDraft>(() => pricingFrom(profile));
  const [draft, setDraft] = useState(kept);
  const [state, setState] = useState<State>("idle");
  const [failed, setFailed] = useState("");
  const status = useRef<HTMLParagraphElement>(null);
  const problem = pricingProblem(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(kept);
  const unit = draft.model === "per_minute" ? "per minute" : "per session";

  const change = (next: PricingDraft) => { setDraft(next); setState("idle"); setFailed(""); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (problem || !editable || !changed) return;
    const body = pricingBody(draft);
    setState("saving");
    setFailed("");
    try {
      await backend.setPricing(body);
      const stored = await backend.getMyProfile();
      if (stored && pricingKept(body, stored)) {
        setKept(draft);
        setState("saved");
      } else {
        setState("dropped");
      }
    } catch (error) {
      setFailed(error instanceof Error ? error.message : "Something went wrong. Try again.");
      setState("idle");
    }
    // The button may be disabled now: hand focus to the words that say what happened.
    status.current?.focus();
  }

  const message = !editable ? "You can set your rates once your profile is approved."
    : problem && changed ? problem
    : state === "saved" ? "Saved. The server returned these rates."
    : state === "dropped" ? "Xoto’s server did not keep these rates, so nothing changed for clients. Tell the Xoto team."
    : changed ? "You have unsaved changes." : "No changes to save.";

  return (
    <form className="space-y-5 border-t border-border pt-6" onSubmit={save} aria-labelledby={`${id}-h`}>
      <div className="space-y-1">
        <h2 id={`${id}-h`} className="text-lg font-semibold">Your rates</h2>
        <p className="text-sm text-muted-foreground">You set these. Clients see them on your profile and pay them in rupees.</p>
      </div>
      <fieldset disabled={!editable} className="space-y-2">
        <legend className="mb-2 text-sm font-bold">How you charge</legend>
        <div className="flex flex-wrap gap-2.5">
          {([["per_minute", "Per minute"], ["fixed_price", "One price per session"]] as [PricingModel, string][]).map(([m, label]) => (
            <Chip key={m} type="radio" name={`${id}-model`} checked={draft.model === m} onChange={() => change({ ...draft, model: m })}>{label}</Chip>
          ))}
        </div>
      </fieldset>
      <div className="space-y-4">
        {MODES.map(([mode, label]) => {
          const rate = draft[mode];
          return (
            <div key={mode} className="space-y-2">
              <div className="flex items-center justify-between gap-4">
                <span className="font-bold">{label}</span>
                <Switch checked={rate.on} label={label} disabled={!editable} onChange={() => change({ ...draft, [mode]: { ...rate, on: !rate.on } })} />
              </div>
              {rate.on && (
                <div className="flex items-center gap-3">
                  <span aria-hidden className="text-lg font-bold">₹</span>
                  <input className={`${field} min-w-0 flex-1 sm:w-40 sm:flex-none`} inputMode="numeric" maxLength={6} disabled={!editable} aria-label={`${label}, rupees ${unit}`} placeholder={`Up to ${RUPEES_MAX.toLocaleString("en-IN")}`} value={rate.rupees} onChange={(e) => change({ ...draft, [mode]: { ...rate, rupees: e.target.value.replace(/\D/g, "") } })} />
                  <span className="shrink-0 whitespace-nowrap text-sm text-muted-foreground">{unit}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!problem && (draft.audio.on || draft.video.on) && (
        <p className="text-sm text-muted-foreground">Preview: {MODES.filter(([m]) => draft[m].on).map(([m, l]) => `${l.split(" ")[0]} ${rupees(Number(draft[m].rupees))} ${unit}`).join(" · ")}</p>
      )}
      <Offline online={online} />
      <p ref={status} tabIndex={-1} role="status" id={`${id}-status`} className="text-sm font-bold">{message}</p>
      {failed && <p role="alert" className="text-sm font-bold text-destructive">{failed}</p>}
      <button type="submit" className={`${cta} lg:w-fit lg:px-10`} disabled={!editable || !changed || !!problem || state === "saving" || !online} aria-describedby={`${id}-status`}>{state === "saving" ? "Saving…" : "Save rates"}</button>
    </form>
  );
}
