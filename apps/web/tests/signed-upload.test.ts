import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { putSignedObject } from "@/lib/api/signed-upload";

describe("putSignedObject", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const put = () => putSignedObject("https://bucket.example/files/a", { method: "PUT", body: new ArrayBuffer(4), credentials: "omit" });

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { onLine: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("resolves when the storage accepts the bytes", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    await expect(put()).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "PUT", credentials: "omit" });
  });

  it("blames the storage, not the connection, when fetch fails while online", async () => {
    // Un rechazo de R2 sin cabeceras CORS llega así: TypeError aunque haya red.
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(put()).rejects.toMatchObject({ code: "storage/upload-failed" });
  });

  it("reports offline when the browser has no network", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(put()).rejects.toMatchObject({ code: "network/offline" });
  });

  it("reports a readable rejection as a storage failure", async () => {
    fetchMock.mockResolvedValue(new Response("<Error/>", { status: 403 }));
    await expect(put()).rejects.toMatchObject({ code: "storage/upload-failed" });
  });
});
