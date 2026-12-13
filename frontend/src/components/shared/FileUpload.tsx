"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { textLink } from "@/components/shared/ui";
import { ApiError } from "@/services/backend";
import { acceptedTypes, completeFile, deleteFile, downloadFile, fileError, isProfileImage, stageFile, storageStatus, uploadProblem, type StoragePurpose, type StorageStatus } from "@/services/fileStorage";

export function useStorageStatus() {
  const [status, setStatus] = useState<StorageStatus | null>();
  useEffect(() => {
    let active = true;
    storageStatus().then(
      (value) => { if (active) setStatus(value); },
      () => { if (active) setStatus(null); },
    );
    return () => { active = false; };
  }, []);
  return status;
}

export function StoredPhoto({ fileId, className, fallback }: { fileId?: string | null; className: string; fallback?: ReactNode }) {
  const [photo, setPhoto] = useState<{ id: string; url: string }>();
  const [retry, setRetry] = useState(false);

  useEffect(() => {
    if (!fileId) return;
    let active = true;
    downloadFile(fileId).then(
      ({ url }) => { if (active) setPhoto({ id: fileId, url }); },
      () => { if (active) setPhoto(undefined); },
    );
    return () => { active = false; };
  }, [fileId, retry]);

  if (!photo || photo.id !== fileId) return fallback;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- private, short-lived URL requested in the browser
    <img src={photo.url} className={className} alt="Profile photo" referrerPolicy="no-referrer" onError={() => {
      setPhoto(undefined);
      if (!retry) setRetry(true);
    }} />
  );
}

export function FileDownload({ fileId, label }: { fileId: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function open() {
    setBusy(true);
    setError("");
    try {
      const { url } = await downloadFile(fileId);
      const link = document.createElement("a");
      link.href = url;
      link.referrerPolicy = "no-referrer";
      link.click();
    } catch (error) {
      setError(fileError(error));
    } finally {
      setBusy(false);
    }
  }
  return <div>
    <button type="button" className={textLink} onClick={open} disabled={busy}>{busy ? "Preparing download…" : label}</button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}

interface UploadProps {
  label: string;
  purpose: StoragePurpose;
  status: StorageStatus;
  fileId?: string | null;
  onChange: (id: string | null) => void;
  onBusy?: (busy: boolean) => void;
}

export function FileUpload({ label, purpose, status, fileId, onChange, onBusy }: UploadProps) {
  const input = useId();
  const image = isProfileImage(purpose);
  const limit = image ? status.max_image_bytes : status.max_document_bytes;
  const [selected, setSelected] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [pendingId, setPendingId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [activity, setActivity] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function save() {
    if (!selected || busy) return;
    setBusy(true);
    onBusy?.(true);
    setError("");
    let id = pendingId;
    try {
      if (!id) {
        setProgress(0);
        setActivity("Uploading…");
        id = await stageFile(selected, purpose, setProgress);
        setPendingId(id);
      }
      setActivity("Checking file…");
      await completeFile(id);
      onChange(id);
      setSelected(undefined);
      setPreview(undefined);
      setPendingId(undefined);
      setActivity("File saved.");
      if (fileId) {
        try {
          await deleteFile(fileId);
        } catch {
          setActivity("New file saved. The previous file is awaiting cleanup.");
        }
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 409 || error.status === 422)) setPendingId(undefined);
      setError(fileError(error));
      setActivity("");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  async function remove() {
    if (!fileId || busy) return;
    setBusy(true);
    onBusy?.(true);
    setError("");
    setActivity("Removing file…");
    try {
      await deleteFile(fileId);
      onChange(null);
      setActivity("File removed.");
    } catch (error) {
      setError(fileError(error));
      setActivity("");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  const photoClass = "size-16 rounded-full object-cover";
  return <div className="space-y-2">
    <label className="block text-sm font-bold" htmlFor={input}>{label}</label>
    {selected && preview ? (
      // eslint-disable-next-line @next/next/no-img-element -- local file preview
      <img src={preview} alt="Selected image preview" className={photoClass} />
    ) : image && <StoredPhoto key={fileId} fileId={fileId} className={photoClass} />}
    {fileId && !image && <FileDownload fileId={fileId} label="Download attached file" />}
    <input id={input} className="block max-w-full text-sm" type="file" accept={acceptedTypes(purpose).join(",")} disabled={busy} onChange={(event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      const problem = uploadProblem(file, purpose, limit);
      setError(problem);
      setActivity("");
      setPreview(!problem && file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined);
      setSelected(problem ? undefined : file);
      setPendingId(undefined);
    }} />
    {selected && <p className="break-all text-sm">{selected.name}</p>}
    {busy && activity === "Uploading…" && <progress aria-label="File upload progress" max={100} value={progress} />}
    <div className="flex flex-wrap gap-4">
      {selected && <button type="button" className={textLink} onClick={save} disabled={busy}>{error ? "Retry upload" : fileId ? "Replace file" : "Upload file"}</button>}
      {fileId && <button type="button" className={textLink} onClick={remove} disabled={busy}>Remove file</button>}
    </div>
    {activity && <p role="status" className="text-sm">{activity}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}

export function ProfilePhotoUpload({ purpose }: { purpose: "client_profile" | "therapist_profile" | "companion_profile" }) {
  const status = useStorageStatus();
  return status ? <ProfilePhotoEditor purpose={purpose} status={status} /> : null;
}

function ProfilePhotoEditor({ purpose, status }: Pick<UploadProps, "purpose" | "status">) {
  const [fileId, setFileId] = useState(status.photo_file_id);
  return <FileUpload label="Profile photo" purpose={purpose} status={status} fileId={fileId} onChange={setFileId} />;
}
