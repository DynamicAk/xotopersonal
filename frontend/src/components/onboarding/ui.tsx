import { Check } from "lucide-react";

/** A large choice that turns sun yellow when picked. A real radio underneath. */
export function Choice({ name, checked, onChange, title, text, lead }: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  text: string;
  lead?: React.ReactNode;
}) {
  return (
    <label className="group flex min-h-16 cursor-pointer select-none items-center gap-4 rounded-2xl border border-input bg-background p-4 transition-[scale] duration-150 has-checked:border-pop-ink has-checked:bg-pop-sun has-checked:text-pop-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring active:scale-[0.99]">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="peer sr-only" />
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block text-lg leading-snug font-bold">{title}</span>
        <span className="mt-1 block text-[0.9375rem] text-muted-foreground group-has-checked:text-pop-ink">{text}</span>
      </span>
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center self-start rounded-full border border-input bg-background text-primary peer-checked:border-transparent">
        <Check className="size-4 opacity-0 transition-opacity group-has-checked:opacity-100" strokeWidth={3} />
      </span>
    </label>
  );
}

/** A small pick-several or pick-one pill. */
export function Chip({ type = "checkbox", name, checked, onChange, children }: {
  type?: "radio" | "checkbox";
  name: string;
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer select-none items-center rounded-full border-2 border-input bg-background px-4 text-[0.9375rem] font-bold has-checked:border-pop-ink has-checked:bg-pop-sun has-checked:text-pop-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
    </label>
  );
}

export const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
