"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Next } from "@/components/apply/Next";
import { ApplyGate } from "@/components/apply/ApplyGate";
import { ApplicationFiles, useApplicationFiles } from "@/components/apply/ApplicationFiles";
import { Frame } from "@/components/onboarding/Frame";
import { AboutStep, CompanionFacts, NameStep, Preview, PromptsStep, TopicsStep, VibeStep } from "@/components/onboarding/ProfileSteps";
import { Offline } from "@/components/shared/ui";
import { COMPANION_COPY } from "@/content/apply";
import { useOnline } from "@/hooks/useOnline";
import { blink } from "@/lib/eyes";
import { buildCompanionApplication, draftKey } from "@/services/application";
import { ApiError, backend } from "@/services/backend";
import { type Draft, missing, resolveStep, restore, type Step, stepsFor } from "@/services/onboarding";
import { read, write } from "@/services/storage";

type CompanionStep = keyof typeof COMPANION_COPY;
const STEPS = stepsFor("companion", true).filter((s): s is CompanionStep => s in COMPANION_COPY);

function Form({ uid, reapply }: { uid: string; reapply: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const online = useOnline();
  const key = draftKey("companion", uid);
  const files = useApplicationFiles(key);
  // The answers are for a companion whatever an older draft says.
  const [draft, setDraft] = useState<Draft>(() => ({ ...restore(read(key, {})), as: "companion", pro: false }));
  const [full, setFull] = useState(false);
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const behind = useRef(0);

  const wanted = params.get("step") ?? "";
  const resolved = resolveStep("companion", wanted, true, draft);
  const step: CompanionStep = STEPS.includes(resolved as CompanionStep) ? (resolved as CompanionStep) : STEPS[0];
  const index = STEPS.indexOf(step);
  const url = (s: Step) => `/account/apply/companion?step=${s}`;
  // Opened from "Change" on the card: one edit, then straight back to the card.
  const editing = params.get("from") === "preview" && step !== "preview";

  useEffect(() => {
    const popped = () => { behind.current = Math.max(0, behind.current - 1); };
    window.addEventListener("popstate", popped);
    return () => window.removeEventListener("popstate", popped);
  }, []);
  useEffect(() => { if (wanted !== step) router.replace(url(step), { scroll: false }); });

  const push = (href: string) => { behind.current += 1; router.push(href); };
  const back = () => (behind.current > 0 ? router.back() : router.replace(index > 0 ? url(STEPS[index - 1]) : "/account/apply"));

  function update(patch: Partial<Draft>) {
    const value = { ...draft, ...patch };
    setDraft(value);
    try { write(key, value); setFull(false); } catch { setFull(true); }
  }

  async function send() {
    if (busy.current || files.busy) return;
    const bad = STEPS.find((s) => missing(s, draft));
    if (bad) { router.replace(url(bad)); return; }
    busy.current = true;
    setSending(true);
    setProblem("");
    try {
      await backend.applyAsProfessional({ ...buildCompanionApplication(draft), verification_file_ids: files.ids });
    } catch (e) {
      // Already applied (another tab or device): the status is the truth, so carry on to it. When applying again, a 409 means the
      // backend has not opened that yet, and nothing was sent.
      if (reapply || !(e instanceof ApiError && e.status === 409)) {
        setProblem(reapply && e instanceof ApiError && e.status === 409 ? "Applying again isn’t open yet. Your answers are kept, so try again later." : e instanceof Error ? e.message : "Something went wrong. Try again.");
        busy.current = false;
        setSending(false);
        return;
      }
    }
    try { files.clear(); } catch { /* the draft is only a convenience */ }
    blink();
    router.replace("/account/apply");
  }

  const why = files.busy ? "Wait for the file operation to finish." : step === "preview" && !online ? "You’re offline. Reconnect to send." : missing(step, draft);
  const [title, guide] = COMPANION_COPY[step];
  const next = STEPS[index + 1];
  const props = { draft, update };

  return (
    <Frame
      screen={step} order={index} title={title} guide={guide}
      progress={{ at: index + 1, of: STEPS.length }}
      onBack={back}
      footer={step === "preview"
        ? <Next label={sending ? "Sending…" : "Send for review"} onClick={send} why={why} busy={sending} />
        : editing ? <Next label="Back to your card" onClick={() => push(url("preview"))} why={why} />
        : <Next label="Continue" onClick={() => push(url(next))} why={why} />}
    >
      {full && <p role="alert" className="text-sm font-bold text-destructive">This browser’s storage is full, so a refresh would lose your answers.</p>}
      <Offline online={online} />
      {step === "name" && <><NameStep {...props} onEnter={() => { if (!why) push(url(next)); }} /><CompanionFacts /></>}
      {step === "vibe" && <VibeStep {...props} />}
      {step === "about" && <AboutStep {...props} />}
      {step === "prompts" && <PromptsStep {...props} />}
      {step === "topics" && <TopicsStep {...props} />}
      {step === "preview" && <Preview {...props} edit={(s) => `${url(s)}&from=preview`} />}
      {step === "preview" && !sending && <ApplicationFiles files={files} />}
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
    </Frame>
  );
}

export function CompanionApply() {
  return <ApplyGate next="/account/apply/companion">{(uid, reapply) => <Form uid={uid} reapply={reapply} />}</ApplyGate>;
}
