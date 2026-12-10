import { BOARD_FIELDS, encodeStamp, fileUploadResponseSchema, type PushRequest, type SyncBoard, type SyncElement, type SyncFolder, type SyncTag } from "@trazo/shared";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { TEST_ORIGIN } from "./helpers.js";

export const stamp = (ms: number, device = "dev-a") => encodeStamp(ms, 0, device);

export function board(id: string, overrides: Partial<SyncBoard> = {}, at = 1): SyncBoard {
  return {
    id,
    title: `Tablero ${id}`,
    folderId: null,
    tagIds: [],
    favoritedAt: null,
    trashedAt: null,
    createdAt: 1000,
    contentUpdatedAt: 1000,
    appState: {},
    clocks: Object.fromEntries(BOARD_FIELDS.map((field) => [field, stamp(at)])) as SyncBoard["clocks"],
    ...overrides,
  };
}

export function folder(id: string, overrides: Partial<SyncFolder> = {}): SyncFolder {
  return { id, name: `Carpeta ${id}`, position: 0, createdAt: 1000, clocks: { name: stamp(1), position: stamp(1) }, deleted: false, ...overrides };
}

export function tag(id: string, overrides: Partial<SyncTag> = {}): SyncTag {
  return { id, name: `Etiqueta ${id}`, color: "violet", createdAt: 1000, clocks: { name: stamp(1), color: stamp(1) }, deleted: false, ...overrides };
}

export function element(id: string, version: number, overrides: Partial<SyncElement> = {}): SyncElement {
  return { id, type: "rectangle", version, versionNonce: 10, isDeleted: false, index: `a${id}`, updated: 2000 + version, x: version, ...overrides };
}

export function pushBody(partial: Partial<PushRequest>): PushRequest {
  return { epoch: null, boards: [], folders: [], tags: [], library: [], scenes: [], purges: [], ...partial };
}

export function client(app: NestExpressApplication, cookie: string) {
  const server = app.getHttpServer();
  return {
    push: (body: PushRequest) =>
      request(server).post("/api/sync/push").set("Origin", TEST_ORIGIN).set("Cookie", cookie).send(body),
    pull: (query: Record<string, string | number> = {}) =>
      request(server).get("/api/sync/pull").query(query).set("Cookie", cookie),
    post: (path: string, body?: unknown) =>
      request(server).post(path).set("Origin", TEST_ORIGIN).set("Cookie", cookie).send(body ?? {}),
    get: (path: string) => request(server).get(path).set("Cookie", cookie),
    patch: (path: string, body: unknown) =>
      request(server).patch(path).set("Origin", TEST_ORIGIN).set("Cookie", cookie).send(body as object),
    delete: (path: string) => request(server).delete(path).set("Origin", TEST_ORIGIN).set("Cookie", cookie),
  };
}

/** Sube una imagen como lo hace la app: URL firmada (almacén en memoria), PUT y commit. */
export async function uploadFile(
  app: NestExpressApplication,
  api: Pick<ReturnType<typeof client>, "post">,
  id: string,
  bytes: Uint8Array,
  uploadPath = "/api/files/upload-url",
  commitPath = (fileId: string) => `/api/files/${fileId}/commit`,
) {
  const response = fileUploadResponseSchema.parse(
    (await api.post(uploadPath, { id, mimeType: "image/png", size: bytes.byteLength }).expect(200)).body,
  );
  if (response.exists) return;
  const url = new URL(response.url);
  await request(app.getHttpServer())
    .put(`${url.pathname}${url.search}`)
    .set("Origin", TEST_ORIGIN)
    .set("Content-Type", "image/png")
    .send(Buffer.from(bytes))
    .expect(200);
  await api.post(commitPath(id)).expect(200);
}
