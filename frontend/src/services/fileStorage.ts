import { ApiError, backend } from "./backend.ts";

export type StoragePurpose = "client_profile" | "therapist_profile" | "companion_profile" | "verification" | "certificate" | "registration";
export type StorageStatus = { enabled: true; max_image_bytes: number; max_document_bytes: number; photo_file_id: string | null };
export type UploadPermission = { file_id: string; url: string; fields: Record<string, string>; expires_in: number };
export type DownloadPermission = { url: string; expires_in: number; original_name: string };

export const isProfileImage = (purpose: StoragePurpose) => purpose.endsWith("_profile");

const extensions: Record<string, string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "application/pdf": ["pdf"],
};

export function acceptedTypes(purpose: StoragePurpose) {
  return isProfileImage(purpose)
    ? ["image/jpeg", "image/png", "image/webp"]
    : ["image/jpeg", "image/png", "application/pdf"];
}

export function uploadProblem(file: Pick<File, "name" | "size" | "type">, purpose: StoragePurpose, limit: number) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!acceptedTypes(purpose).includes(file.type) || !extensions[file.type]?.includes(extension)) {
    return isProfileImage(purpose) ? "Choose a JPEG, PNG, or WebP image." : "Choose a PDF, JPEG, or PNG file.";
  }
  if (file.size < 1 || file.size > limit) return `Choose a file between 1 byte and ${limit / 1024 ** 2} MB.`;
  return "";
}

export async function storageStatus() {
  try {
    return await backend.storageStatus();
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 503)) return null;
    throw error;
  }
}

function sendToS3(permission: UploadPermission, file: File, progress: (percent: number) => void) {
  const data = new FormData();
  for (const [name, value] of Object.entries(permission.fields)) data.append(name, value);
  data.append("file", file);
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () => reject(new Error("Upload to file storage failed. Try again."));
    request.open("POST", permission.url);
    request.timeout = 120_000;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.round(100 * event.loaded / event.total));
    };
    request.onload = () => request.status >= 200 && request.status < 300 ? resolve() : fail();
    request.onerror = fail;
    request.ontimeout = fail;
    request.send(data);
  });
}

export async function stageFile(file: File, purpose: StoragePurpose, progress: (percent: number) => void) {
  const permission = await backend.requestStorageUpload({
    original_name: file.name, size_bytes: file.size, content_type: file.type, purpose,
  });
  await sendToS3(permission, file, progress);
  return permission.file_id;
}

export const completeFile = (id: string) => backend.completeStorageUpload(id);
export const deleteFile = (id: string) => backend.deleteStorageFile(id);
export const downloadFile = (id: string) => backend.storageDownload(id);

export function fileError(error: unknown) {
  if (error instanceof ApiError && error.detail) return error.detail;
  return error instanceof Error ? error.message : "File storage request failed. Try again.";
}
