"use client";

import Link from "next/link";
import { useState } from "react";
import { cta, Loading, page, textLink } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { chooseWant, hidesProfessionals, savedWant } from "@/services/onboarding";

/**
 * Companions and professionals are different products. Someone who chose companions is asked before they are shown
 * professionals, rather than redirected, so a link from the home page can still be followed on purpose.
 */
export function ProfessionalsGate({ children }: { children: React.ReactNode }) {
  const client = useClient();
  const [, refresh] = useState(0);
  // Until the browser's saved choice is known, show nothing that could be the wrong world.
  if (!client) return <Loading />;
  if (!hidesProfessionals(savedWant())) return children;
  return (
    <div className={page}>
      <h1 className="text-2xl font-semibold">You chose companions</h1>
      <p className="text-muted-foreground">Companions are for friendly chat. Professional counselling is a separate service, with registered professionals.</p>
      <Link className={cta} href="/friends">See companions</Link>
      <button type="button" className={textLink} onClick={() => { chooseWant("professional"); refresh((n) => n + 1); }}>Show professionals instead</button>
    </div>
  );
}
