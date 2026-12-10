import { fileUploadResponseSchema, pushResponseSchema } from "@trazo/shared";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FilesService, ORPHAN_GRACE_MS } from "../src/files/files.service.js";
import { createTestApp, signInAsTestUser, TEST_ORIGIN, type TestApp } from "./helpers.js";
import { board, client, element, pushBody } from "./sync-fixtures.js";

const BYTES = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);

describe("files", () => {
  let testApp: TestApp;
  let api: ReturnType<typeof client>;

  beforeAll(async () => {
    testApp = await createTestApp({ E2E_TEST_AUTH: "1" });
  });

  afterAll(() => testApp.close());

  beforeEach(async () => {
    api = client(testApp.app, await signInAsTestUser(testApp.app, `f-${crypto.randomUUID().slice(0, 8)}`));
  });

  /** Sigue una URL firmada (absoluta, en el origen de la app) contra el servidor de pruebas. */
  const signedPath = (url: string) => {
    const parsed = new URL(url);
    expect(parsed.origin).toBe(TEST_ORIGIN);
    return `${parsed.pathname}${parsed.search}`;
  };

  async function upload(id: string, bytes = BYTES) {
    const response = fileUploadResponseSchema.parse(
      (await api.post("/api/files/upload-url", { id, mimeType: "image/png", size: bytes.byteLength }).expect(200)).body,
    );
    if (response.exists) return response;
    await request(testApp.app.getHttpServer())
      .put(signedPath(response.url))
      .set("Origin", TEST_ORIGIN)
      .set("Content-Type", "image/png")
      .send(Buffer.from(bytes))
      .expect(200);
    await api.post(`/api/files/${id}/commit`).expect(200);
    return response;
  }

  const imageScene = (fileId: string, version = 1, isDeleted = false) =>
    pushBody({ scenes: [{ boardId: "b1", elements: [element("img", version, { type: "image", fileId, isDeleted })] }] });

  it("asks for images the server does not have yet", async () => {
    await api.push(pushBody({ boards: [board("b1")] })).expect(200);
    const response = pushResponseSchema.parse((await api.push(imageScene("file-1")).expect(200)).body);
    expect(response.missingFileIds).toEqual(["file-1"]);
  });

  it("uploads through a signed URL, then serves it through a redirect", async () => {
    expect((await upload("file-1")).exists).toBe(false);
    expect((await upload("file-1")).exists).toBe(true);

    const redirect = await api.get("/api/files/file-1").expect(302);
    const body = await request(testApp.app.getHttpServer()).get(signedPath(redirect.headers.location!)).expect(200);
    expect(new Uint8Array(body.body as Buffer)).toEqual(BYTES);

    await api.push(pushBody({ boards: [board("b1")] })).expect(200);
    const response = pushResponseSchema.parse((await api.push(imageScene("file-1")).expect(200)).body);
    expect(response.missingFileIds).toEqual([]);
  });

  it("refuses to commit an upload whose size does not match", async () => {
    await api.post("/api/files/upload-url", { id: "short", mimeType: "image/png", size: 99 }).expect(200);
    await api.post("/api/files/short/commit").expect(409);
  });

  it("refuses tampered signed URLs", async () => {
    const response = fileUploadResponseSchema.parse(
      (await api.post("/api/files/upload-url", { id: "x", mimeType: "image/png", size: 8 }).expect(200)).body,
    );
    if (response.exists) throw new Error("unexpected");
    const tampered = signedPath(response.url).replace(/size=8/, "size=9");
    await request(testApp.app.getHttpServer()).put(tampered).set("Origin", TEST_ORIGIN).send(Buffer.from(BYTES)).expect(403);
  });

  it("does not serve another user's file", async () => {
    await upload("private");
    const intruder = client(testApp.app, await signInAsTestUser(testApp.app, `i-${crypto.randomUUID().slice(0, 8)}`));
    await intruder.get("/api/files/private").expect(404);
  });

  it("rejects files over the size cap", async () => {
    await api.post("/api/files/upload-url", { id: "huge", mimeType: "image/png", size: 11 * 1024 * 1024 }).expect(400);
  });

  it("collects images no visible element uses after the grace period", async () => {
    const service = testApp.app.get(FilesService);
    await api.push(pushBody({ boards: [board("b1")] })).expect(200);
    await upload("kept");
    await upload("dropped");
    await api.push(imageScene("kept")).expect(200);

    const now = Date.now();
    await service.collectGarbage(now);
    await service.collectGarbage(now + ORPHAN_GRACE_MS + 1000);
    await api.get("/api/files/kept").expect(302);
    await api.get("/api/files/dropped").expect(404);
  });

  it("revives an image that is used again before the grace period ends", async () => {
    const service = testApp.app.get(FilesService);
    await api.push(pushBody({ boards: [board("b1")] })).expect(200);
    await upload("back");
    await service.collectGarbage(Date.now());
    await api.push(imageScene("back")).expect(200);
    await service.collectGarbage(Date.now() + ORPHAN_GRACE_MS + 1000);
    await api.get("/api/files/back").expect(302);
  });
});
