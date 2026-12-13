"use client";

import { useState } from "react";
import { FileUpload, useStorageStatus } from "@/components/shared/FileUpload";
import { readTab, remove, writeTab } from "@/services/storage";

const slots = [
  ["verification", "Verification document"],
  ["certificate", "Professional certificate"],
  ["registration", "Registration document"],
] as const;
type Purpose = typeof slots[number][0];
type Attachments = Partial<Record<Purpose, string | null>>;

export function useApplicationFiles(draftKey: string) {
  const key = `${draftKey}.files`;
  const [attached, setAttached] = useState<Attachments>(() => readTab(key, {}));
  const [working, setWorking] = useState<Purpose[]>([]);
  const ids = slots.map(([purpose]) => attached[purpose]).filter((id): id is string => typeof id === "string");

  function change(purpose: Purpose, id: string | null) {
    setAttached((current) => ({ ...current, [purpose]: id }));
    try { writeTab(key, { ...readTab<Attachments>(key, {}), [purpose]: id }); } catch { /* draft stays in memory */ }
  }

  function setBusy(purpose: Purpose, busy: boolean) {
    setWorking((current) => busy ? [...current, purpose] : current.filter((value) => value !== purpose));
  }

  function clear() {
    if (typeof window !== "undefined") window.sessionStorage.removeItem(`xoto.${key}`);
    remove(draftKey);
  }

  return { attached, change, setBusy, clear, ids, busy: working.length > 0 };
}

export function ApplicationFiles({ files, showOptionalNote = false }: { files: ReturnType<typeof useApplicationFiles>; showOptionalNote?: boolean }) {
  const status = useStorageStatus();
  if (!status) return showOptionalNote && status === null ? <p className="rounded-2xl bg-muted p-4 text-sm">You can submit your application without documents.</p> : null;
  return <div className="space-y-4">
    {slots.map(([purpose, label]) => (
      <FileUpload key={purpose} label={label} purpose={purpose} status={status} fileId={files.attached[purpose]}
        onChange={(id) => files.change(purpose, id)} onBusy={(busy) => files.setBusy(purpose, busy)} />
    ))}
  </div>;
}
