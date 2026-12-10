import { SHARE_TOKEN_HEADER } from "@trazo/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import { missingImageIds, toBinaryFile } from "@/lib/excalidraw/remote-files";
import { createBoardShare, fetchSharedBoard, revokeShare } from "@/lib/api/shares";
import { AppError } from "@/lib/errors";

const board = { title: "Plan", appState: {}, elements: [{ id: "a", type: "rectangle", version: 1, versionNonce: 1, isDeleted: false, index: "a0" }] };

function stubFetch(response: Response) {
  const fetchMock = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { ...init, headers: { "Content-Type": "application/json", ...init.headers } });

describe("shared board client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the token as a header and the ETag it has", async () => {
    const fetchMock = stubFetch(json(board, { headers: { ETag: '"7"' } }));
    expect(await fetchSharedBoard("id 1", "tok", '"6"')).toEqual({ changed: true, board, etag: '"7"' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/public/shares/id%201");
    expect(init.headers).toEqual({ [SHARE_TOKEN_HEADER]: "tok", "If-None-Match": '"6"' });
  });

  it("reports no change on 304 and a dead link on 404", async () => {
    stubFetch(new Response(null, { status: 304 }));
    expect(await fetchSharedBoard("id", "tok", '"6"')).toEqual({ changed: false });
    stubFetch(json({ code: "not_found" }, { status: 404 }));
    await expect(fetchSharedBoard("id", "tok", null)).rejects.toEqual(new AppError("share/not-found"));
  });

  it("explains a board that has not synced yet", async () => {
    stubFetch(json({ code: "not_found" }, { status: 404 }));
    const error = await createBoardShare("b1").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("share/board-not-synced");
  });

  it("treats revoking an already revoked link as done", async () => {
    stubFetch(json({ code: "not_found" }, { status: 404 }));
    await expect(revokeShare("gone")).resolves.toBeUndefined();
    stubFetch(new Response(null, { status: 204 }));
    await expect(revokeShare("live")).resolves.toBeUndefined();
  });
});

describe("remote images", () => {
  it("lists each visible image once, skipping the loaded ones", () => {
    const elements = [
      { type: "image", fileId: "f1" },
      { type: "image", fileId: "f1" },
      { type: "image", fileId: "f2", isDeleted: true },
      { type: "image", fileId: "f3" },
      { type: "rectangle", fileId: "f4" },
      { type: "image", fileId: null },
    ];
    expect(missingImageIds(elements, new Set(["f3"]))).toEqual(["f1"]);
  });

  it("turns downloaded bytes into an Excalidraw file", async () => {
    const file = await toBinaryFile("f1", new Blob([new Uint8Array([1, 2])], { type: "image/jpeg" }), 5);
    expect(file).toEqual({ id: "f1", mimeType: "image/jpeg", dataURL: "data:image/jpeg;base64,AQI=", created: 5 });
  });
});

describe("waitForSync", () => {
  it("resolves after a pass that ended after the given time, or times out", async () => {
    const { setSyncStatus, waitForSync } = await import("@/lib/sync/sync-store");
    setSyncStatus({ phase: "idle", lastSyncedAt: 100, error: null });
    expect(await waitForSync(50, 10)).toBe(true);
    const waiting = waitForSync(200, 1000);
    setSyncStatus({ phase: "syncing" });
    setSyncStatus({ phase: "idle", lastSyncedAt: 250 });
    expect(await waiting).toBe(true);
    expect(await waitForSync(300, 10)).toBe(false);
  });
});
