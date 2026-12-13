import { rupees } from "@/components/shared/ui";
import { PROFESSIONALS } from "@/services/professionals";
import { demoAuth } from "@/services/firebase";

export interface Face {
  id: string;
  name: string;
  label: string;
  price: string;
  detail: string;
  href: string;
}

export const professionalFaces: (Face & { concerns: string[] })[] = PROFESSIONALS.map((p) => ({
  id: p.id,
  name: p.name,
  label: p.qualification,
  price: `${rupees(p.priceInr)} for ${p.blockMinutes} min`,
  detail: p.languages.join(", "),
  href: demoAuth ? `/therapy/p/${p.id}` : "/people",
  concerns: p.concerns,
}));
