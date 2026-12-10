import { describe, expect, it } from "vitest";
import { S3Storage } from "../src/storage/s3-storage.js";

/**
 * Contra un S3 real (RustFS de `pnpm stack:deps`): solo corre con `S3_TEST_ENDPOINT`, p. ej.
 * `S3_TEST_ENDPOINT=http://127.0.0.1:9000 pnpm --filter @trazo/api test s3-storage`.
 */
const endpoint = process.env.S3_TEST_ENDPOINT;
const ORIGIN = process.env.S3_TEST_ORIGIN ?? "http://localhost:8080";

describe.skipIf(!endpoint)("S3Storage against a real S3", () => {
  const storage = new S3Storage({
    endpoint: endpoint ?? "",
    publicEndpoint: endpoint ?? "",
    region: "auto",
    accessKeyId: process.env.S3_TEST_ACCESS_KEY_ID ?? "trazo",
    secretAccessKey: process.env.S3_TEST_SECRET_ACCESS_KEY ?? "trazo-local-secret",
    bucket: process.env.S3_TEST_BUCKET ?? "trazo-files",
  });
  const key = `files/test/${crypto.randomUUID()}`;
  const bytes = new TextEncoder().encode("png-bytes");

  it("uploads through a signed URL that pins type and size, then downloads with CORS", async () => {
    const upload = await storage.presignUpload(key, "image/png", bytes.byteLength);
    const wrongSize = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: new Uint8Array([1, 2, 3]) });
    expect(wrongSize.ok).toBe(false);
    const ok = await fetch(upload.url, { method: "PUT", headers: { ...upload.headers, Origin: ORIGIN }, body: bytes });
    expect(ok.status).toBe(200);
    expect(await storage.sizeOf(key)).toBe(bytes.byteLength);

    const download = await fetch(await storage.presignDownload(key), { headers: { Origin: ORIGIN } });
    expect(download.status).toBe(200);
    expect(download.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(bytes);

    await storage.delete(key);
    expect(await storage.sizeOf(key)).toBeNull();
  });

  it("puts objects from the server and signs downloads as attachments", async () => {
    const backupKey = `backups/test/${crypto.randomUUID()}.zip`;
    await storage.put(backupKey, bytes, "application/zip");
    expect(await storage.get(backupKey)).toEqual(bytes);

    const download = await fetch(await storage.presignDownload(backupKey, "trazo-backup-2026-01-02.zip"));
    expect(download.status).toBe(200);
    expect(download.headers.get("content-disposition")).toBe('attachment; filename="trazo-backup-2026-01-02.zip"');

    await storage.delete(backupKey);
  });
});
