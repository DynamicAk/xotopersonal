import assert from "node:assert/strict";
import test from "node:test";
import { createBackend } from "./backend.ts";
import { acceptedTypes, uploadProblem } from "./fileStorage.ts";

test("file picker enforces the purpose, extension, and configured byte limit", () => {
  assert.deepEqual(acceptedTypes("registration"), ["image/jpeg", "image/png", "application/pdf"]);
  const photo = { name: "headshot.PNG", type: "image/png", size: 5 };
  assert.equal(uploadProblem(photo, "companion_profile", 5), "");
  assert.match(uploadProblem(photo, "client_profile", 4), /between/);
  assert.match(uploadProblem({ ...photo, size: 0 }, "client_profile", 5), /between/);
  assert.match(uploadProblem({ ...photo, name: "headshot.svg" }, "client_profile", 5), /JPEG/);
  assert.match(uploadProblem({ ...photo, name: "headshot.webp", type: "image/webp" }, "verification", 5), /PDF/);
});

test("storage operations reuse Firebase authentication and escape file IDs", async () => {
  const seen: { url: string; init?: RequestInit }[] = [];
  const api = createBackend({
    base: "https://example.invalid",
    getToken: async () => "fixture-id-token",
    fetch: async (url, init) => {
      seen.push({ url: String(url), init });
      return new Response(null, { status: 204 });
    },
  });
  await api.storageStatus();
  await api.requestStorageUpload({ original_name: "file.pdf", content_type: "application/pdf", size_bytes: 5, purpose: "certificate" });
  await api.completeStorageUpload("file/id");
  await api.storageDownload("file/id");
  await api.deleteStorageFile("file/id");
  assert.deepEqual(seen.map(({ url, init }) => [url, init?.method ?? "GET"]), [
    ["https://example.invalid/storage/status", "GET"],
    ["https://example.invalid/storage/upload-url", "POST"],
    ["https://example.invalid/storage/file%2Fid/complete", "POST"],
    ["https://example.invalid/storage/file%2Fid/download-url", "GET"],
    ["https://example.invalid/storage/file%2Fid", "DELETE"],
  ]);
  for (const { init } of seen) assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer fixture-id-token");
});
