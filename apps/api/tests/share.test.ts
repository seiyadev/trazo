import { boardShareResponseSchema, SHARE_TOKEN_HEADER, sharedBoardSchema, sharedFileResponseSchema, shareLinkSchema } from "@trazo/shared";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, signInAsTestUser, TEST_ORIGIN, type TestApp } from "./helpers.js";
import { board, client, element, pushBody, stamp, uploadFile } from "./sync-fixtures.js";

describe("read-only share links", () => {
  let testApp: TestApp;
  let api: ReturnType<typeof client>;

  beforeAll(async () => {
    testApp = await createTestApp({ E2E_TEST_AUTH: "1" });
  });

  afterAll(() => testApp.close());

  beforeEach(async () => {
    api = client(testApp.app, await signInAsTestUser(testApp.app, `s-${crypto.randomUUID().slice(0, 8)}`));
    await api
      .push(
        pushBody({
          boards: [board("b1", { title: "Plan", appState: { viewBackgroundColor: "#ffc9c9" } }), board("b2")],
          scenes: [
            { boardId: "b1", elements: [element("2", 1), element("1", 1), element("gone", 1, { isDeleted: true })] },
            { boardId: "b2", elements: [element("img2", 1, { type: "image", fileId: "secret-file" })] },
          ],
        }),
      )
      .expect(200);
  });

  const anonymous = () => request(testApp.app.getHttpServer());
  const share = async (boardId = "b1") => shareLinkSchema.parse((await api.post("/api/shares", { boardId }).expect(201)).body);
  const view = (id: string, token: string | null) => {
    const req = anonymous().get(`/api/public/shares/${id}`);
    return token === null ? req : req.set(SHARE_TOKEN_HEADER, token);
  };

  it("shows the board without an account, only visible elements in canvas order", async () => {
    const link = await share();
    const response = await view(link.id, link.token).expect(200);
    const shared = sharedBoardSchema.parse(response.body);
    expect(shared.title).toBe("Plan");
    expect(shared.appState).toEqual({ viewBackgroundColor: "#ffc9c9" });
    expect(shared.elements.map((e) => e.id)).toEqual(["1", "2"]);
    expect(response.headers.etag).toMatch(/^"\d+"$/);
    expect(response.headers["cache-control"]).toBe("private, no-cache");
  });

  it("keeps one active link per board and lets the owner copy it again", async () => {
    const first = await share();
    expect(await share()).toEqual(first);
    const { share: current } = boardShareResponseSchema.parse((await api.get("/api/shares?boardId=b1").expect(200)).body);
    expect(current).toEqual(first);
    expect(boardShareResponseSchema.parse((await api.get("/api/shares?boardId=b2").expect(200)).body).share).toBeNull();
  });

  it("answers the same 404 for a wrong, missing or other-link token", async () => {
    const link = await share();
    const other = await share("b2");
    await view(link.id, null).expect(404);
    await view(link.id, "wrong").expect(404);
    await view(link.id, other.token).expect(404);
    await view("unknown-id", link.token).expect(404);
    expect((await view(link.id, `${link.token.slice(0, -1)}x`).expect(404)).body).toEqual({ code: "not_found" });
  });

  it("answers 304 until something on the board changes", async () => {
    const link = await share();
    const { etag } = (await view(link.id, link.token).expect(200)).headers as { etag: string };
    await view(link.id, link.token).set("If-None-Match", etag).expect(304);
    await api.push(pushBody({ scenes: [{ boardId: "b1", elements: [element("1", 2)] }] })).expect(200);
    const changed = await view(link.id, link.token).set("If-None-Match", etag).expect(200);
    expect(changed.headers.etag).not.toBe(etag);
    await api.push(pushBody({ boards: [board("b1", { title: "Plan B" }, 50)] })).expect(200);
    expect(sharedBoardSchema.parse((await view(link.id, link.token).set("If-None-Match", changed.headers.etag!).expect(200)).body).title).toBe(
      "Plan B",
    );
  });

  it("stops working when revoked, trashed or purged", async () => {
    const link = await share();
    await api.delete(`/api/shares/${link.id}`).expect(204);
    await view(link.id, link.token).expect(404);
    await api.delete(`/api/shares/${link.id}`).expect(404);

    const next = await share();
    expect(next.id).not.toBe(link.id);
    const trashedClock = stamp(100);
    await api.push(pushBody({ boards: [board("b1", { trashedAt: 5000, clocks: { ...board("b1").clocks, trashedAt: trashedClock } })] })).expect(200);
    await view(next.id, next.token).expect(404);
    await api.push(pushBody({ purges: [{ boardId: "b1", trashedClock }] })).expect(200);
    await view(next.id, next.token).expect(404);
    expect(boardShareResponseSchema.parse((await api.get("/api/shares?boardId=b1").expect(200)).body).share).toBeNull();
    await api.post("/api/shares", { boardId: "b1" }).expect(404);
  });

  it("serves only the images the shared board uses", async () => {
    await uploadFile(testApp.app, api, "photo", new Uint8Array([1, 2, 3]));
    await uploadFile(testApp.app, api, "secret-file", new Uint8Array([4, 5]));
    await api.push(pushBody({ scenes: [{ boardId: "b1", elements: [element("img", 1, { type: "image", fileId: "photo" })] }] })).expect(200);
    const link = await share();
    const file = (fileId: string) => anonymous().get(`/api/public/shares/${link.id}/files/${fileId}`).set(SHARE_TOKEN_HEADER, link.token);

    const { url } = sharedFileResponseSchema.parse((await file("photo").expect(200)).body);
    const signed = new URL(url);
    const bytes = await anonymous().get(`${signed.pathname}${signed.search}`).expect(200);
    expect([...new Uint8Array(bytes.body as Buffer)]).toEqual([1, 2, 3]);
    await file("secret-file").expect(404);
    await anonymous().get(`/api/public/shares/${link.id}/files/photo`).expect(404);
  });

  it("scopes owner endpoints to the session user", async () => {
    const link = await share();
    const intruder = client(testApp.app, await signInAsTestUser(testApp.app, `i-${crypto.randomUUID().slice(0, 8)}`));
    await intruder.post("/api/shares", { boardId: "b1" }).expect(404);
    expect((await intruder.get("/api/shares?boardId=b1").expect(200)).body).toEqual({ share: null });
    await intruder.delete(`/api/shares/${link.id}`).expect(404);
    await view(link.id, link.token).expect(200);
    await anonymous().get("/api/shares?boardId=b1").expect(401);
    await anonymous().post("/api/shares").set("Origin", TEST_ORIGIN).send({ boardId: "b1" }).expect(401);
  });
});
