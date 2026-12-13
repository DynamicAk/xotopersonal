import { PersonRow } from "@/components/shared/PersonRow";
import { rupees } from "@/components/shared/ui";
import type { Professional } from "@/services/types";
import type { DirectoryProfessional } from "@/services/professionals";

export function ProfessionalRow({ p }: { p: Professional | DirectoryProfessional }) {
  const demo = "priceInr" in p;
  return (
    <PersonRow
      href={`/therapy/p/${encodeURIComponent(p.id)}`}
      id={demo ? p.id : ""}
      photoFileId={demo ? undefined : p.photoFileId}
      name={p.name}
      kind={p.qualification}
      detail={[p.registration, p.languages.join(", ")].filter(Boolean).join(" · ")}
      price={demo ? `${rupees(p.priceInr)} · ${p.blockMinutes} min` : p.prices.join(" · ") || "Rate not listed"}
      status={demo ? (p.availableNow ? "Available now" : `Next: ${p.nextSlot ?? "no time listed"}`) : ""}
      live={p.availableNow}
    />
  );
}
