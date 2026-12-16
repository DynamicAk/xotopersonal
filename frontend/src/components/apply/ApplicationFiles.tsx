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

const professionalLabels: Record<Purpose, string> = {
  registration: "Registration certificate",
  certificate: "Highest degree certificate (optional)",
  verification: "Government photo ID (optional)",
};

export function ApplicationFiles({ files, professional = false }: { files: ReturnType<typeof useApplicationFiles>; professional?: boolean }) {
  const status = useStorageStatus();
  if (!status) return professional && status === null ? <p className="rounded-2xl bg-muted p-4 text-sm">Document uploads are unavailable. Try refreshing this step.</p> : null;
  const rows = professional ? [...slots].reverse() : slots;
  return <fieldset className="min-w-0 space-y-3">
    <legend className="sr-only">Supporting documents</legend>
    <p className="text-sm text-muted-foreground">PDF, JPEG or PNG, up to {status.max_document_bytes / 1024 ** 2} MB per file.</p>
    <div className="divide-y divide-border rounded-2xl border border-border bg-card">
      {rows.map(([purpose, label]) => (
        <FileUpload key={purpose} label={professional ? professionalLabels[purpose] : label} purpose={purpose} status={status} fileId={files.attached[purpose]}
          onChange={(id) => files.change(purpose, id)} onBusy={(busy) => files.setBusy(purpose, busy)} />
      ))}
    </div>
  </fieldset>;
}
