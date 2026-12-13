import { cta } from "@/components/shared/ui";

/** The one action on a screen. It is never silently dead: when something is missing, it says what. */
export function Next({ label, onClick, why = "", busy = false }: { label: string; onClick: () => void; why?: string; busy?: boolean }) {
  return (
    <>
      {why && <p id="why" className="text-center text-sm text-muted-foreground">{why}</p>}
      <button type="button" className={cta} disabled={!!why || busy} aria-describedby={why ? "why" : undefined} onClick={onClick}>{label}</button>
    </>
  );
}
