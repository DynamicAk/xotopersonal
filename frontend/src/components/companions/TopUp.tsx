const AMOUNTS = [100, 200, 500];

/** Demo top-up chips, wherever money is short: the sheet, the chat's meter and a direct chat link. */
export function TopUpChips({ onAdd }: { onAdd: (amount: number) => void }) {
  return (
    <div className="w-full space-y-1">
      <div role="group" aria-label="Add money (test UPI)" className="flex gap-2">
        {AMOUNTS.map((a) => (
          <button key={a} type="button" onClick={() => onAdd(a)} className="min-h-11 flex-1 rounded-full border border-input bg-white font-bold tabular-nums hover:border-primary">
            + ₹{a}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">This is a proof of concept and an initial MVP: no real money moves.</p>
    </div>
  );
}
