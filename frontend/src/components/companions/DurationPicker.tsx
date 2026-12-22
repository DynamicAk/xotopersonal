"use client";

import { useId, useState } from "react";

const PRESETS = [10, 15, 30, 45, 60];
const MAX = 180; // the backend accepts 1 to 180 whole minutes

const tile = "flex min-h-16 cursor-pointer select-none flex-col items-center justify-center rounded-2xl border-2 border-input bg-background px-2 py-2 text-center transition-[scale,border-color,background-color] duration-150 ease-out hover:border-pop-ink has-checked:border-pop-ink has-checked:bg-pop-sun has-checked:text-pop-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-disabled:cursor-not-allowed has-disabled:opacity-50 has-disabled:hover:border-input active:scale-[0.97] motion-reduce:transition-none";

/**
 * How long a call may run: five common lengths and an "Other" box, real radios underneath.
 * `value` is whole minutes, or null while the Other box holds something the backend would refuse.
 */
export function DurationPicker({ value, onChange, disabled, label = "How long should a voice or video call run?" }: { value: number | null; onChange: (minutes: number | null) => void; disabled?: boolean; label?: string }) {
  const name = useId();
  const [other, setOther] = useState(false);
  const [text, setText] = useState("");
  const wrong = other && text !== "" && value === null;
  const parse = (s: string) => (/^\d{1,3}$/.test(s) && Number(s) >= 1 && Number(s) <= MAX ? Number(s) : null);

  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="mb-2 text-sm font-bold">{label}</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {PRESETS.map((m) => (
          <label key={m} className={tile}>
            <input type="radio" name={name} className="sr-only" checked={!other && value === m} onChange={() => { setOther(false); onChange(m); }} />
            <span className="display text-2xl leading-none font-extrabold tabular-nums">{m}</span>
            <span className="mt-1 text-xs font-bold">min</span>
          </label>
        ))}
        <label className={tile}>
          <input type="radio" name={name} className="sr-only" checked={other} onChange={() => { setOther(true); onChange(parse(text)); }} />
          <span className="display text-lg leading-none font-extrabold">Other</span>
          <span className="mt-1 text-xs font-bold">1 to {MAX}</span>
        </label>
      </div>
      {other && (
        <div className="space-y-1 motion-safe:transition-[opacity,translate] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] starting:-translate-y-1 starting:opacity-0">
          <label className="flex items-center gap-3 text-sm font-bold">
            Minutes
            <input type="text" inputMode="numeric" autoComplete="off" autoFocus maxLength={3} value={text} aria-invalid={wrong} aria-describedby={`${name}-hint`}
              onChange={(event) => { setText(event.target.value); onChange(parse(event.target.value)); }}
              className="min-h-11 w-24 rounded-xl border-2 border-input bg-background px-3 text-base tabular-nums aria-invalid:border-destructive" />
          </label>
          <p id={`${name}-hint`} role={wrong ? "alert" : undefined} className={wrong ? "text-sm font-bold text-destructive" : "text-xs text-muted-foreground"}>
            {wrong ? `Enter a whole number from 1 to ${MAX}.` : `Enter whole minutes from 1 to ${MAX} to continue.`}
          </p>
        </div>
      )}
    </fieldset>
  );
}
