"use client";

/** One-time age confirmation, shown beside a Start button until it has been ticked once. */
export function AdultCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-center gap-3 text-sm font-bold">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5 accent-primary" />
      I’m 18 or older
    </label>
  );
}
