"use client";

import { Camera, FileUp } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
  const picker = useRef<HTMLInputElement>(null);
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
      setActivity(image ? "Profile photo saved." : "File saved.");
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
      setActivity(image ? "Profile photo removed." : "File removed.");
    } catch (error) {
      setError(fileError(error));
      setActivity("");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  const photoClass = "size-14 shrink-0 rounded-full object-cover";
  const photoAction = "flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full border px-4 py-2 text-center text-sm font-bold disabled:opacity-50";
  const photoButton = `${photoAction} border-input bg-background hover:bg-muted`;
  return <div className={image ? "min-w-0 space-y-3 rounded-xl border border-border bg-muted/40 p-3 sm:p-4" : "min-w-0 space-y-2 p-4"}>
    <label id={`${input}-label`} className="block text-sm font-bold" htmlFor={input}>{label}</label>
    {image && <div className="flex min-w-0 flex-wrap items-center gap-3">
      {selected && preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- local file preview
        <img src={preview} alt="Selected image preview" className={photoClass} />
      ) : <StoredPhoto key={fileId} fileId={fileId} className={photoClass} />}
      <button type="button" className={photoButton} onClick={() => picker.current?.click()} disabled={busy} aria-describedby={`${input}-formats`}>
        <Camera aria-hidden className="size-4 shrink-0" />
        {selected ? "Choose another photo" : fileId ? "Change profile photo" : "Add profile photo"}
      </button>
    </div>}
    {!image && <button type="button" className={photoButton} onClick={() => picker.current?.click()} disabled={busy} aria-describedby={`${input}-label`}>
      <FileUp aria-hidden className="size-4 shrink-0" />
      {selected ? "Choose another file" : fileId ? "Change file" : "Add file"}
    </button>}
    {image && <p id={`${input}-formats`} className="text-sm text-muted-foreground">JPEG, PNG or WebP, up to {limit / 1024 ** 2} MB.</p>}
    {fileId && !image && <FileDownload fileId={fileId} label="Download attached file" />}
    <input ref={picker} id={input} hidden type="file" accept={acceptedTypes(purpose).join(",")} disabled={busy} onChange={(event) => {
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
    {(selected || fileId) && <div className="flex flex-wrap gap-2">
      {selected && <button type="button" className={`${photoAction} border-primary bg-primary text-primary-foreground hover:bg-primary/85`} onClick={save} disabled={busy}>
        {error ? "Retry upload" : image ? "Upload photo" : fileId ? "Replace file" : "Upload file"}
      </button>}
      {fileId && <button type="button" className={photoButton} onClick={remove} disabled={busy}>{image ? "Remove photo" : "Remove file"}</button>}
    </div>}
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
