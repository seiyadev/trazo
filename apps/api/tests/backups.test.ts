import { BACKUP_MANIFEST, type BackupManifest, serverBackupListSchema, serverBackupSchema } from "@trazo/shared";
import { strFromU8, unzipSync } from "fflate";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BACKUP_INTERVAL_MS, BACKUPS_KEPT, BackupsService } from "../src/backups/backups.service.js";
import { createTestApp, signInAsTestUser, TEST_ORIGIN, type TestApp } from "./helpers.js";
import { board, client, element, folder, pushBody } from "./sync-fixtures.js";

describe("server backups", () => {
  let testApp: TestApp;
  let api: ReturnType<typeof client>;
  let userKey: string;

  beforeAll(async () => {
    testApp = await createTestApp({ E2E_TEST_AUTH: "1" });
  });

  afterAll(() => testApp.close());

  beforeEach(async () => {
    userKey = `b-${crypto.randomUUID().slice(0, 8)}`;
    api = client(testApp.app, await signInAsTestUser(testApp.app, userKey));
  });

  async function download(path: string) {
    const redirect = await api.get(path).expect(302);
    const url = new URL(redirect.headers.location!);
    const response = await request(testApp.app.getHttpServer())
      .get(`${url.pathname}${url.search}`)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    return response;
  }

  it("creates a backup with what was synced, lists it and downloads the zip", async () => {
    await api
      .push(
        pushBody({
          folders: [folder("f1")],
          boards: [board("b1", { title: "Plan", folderId: "f1" })],
          scenes: [{ boardId: "b1", elements: [element("1", 1), element("2", 1, { isDeleted: true })] }],
        }),
      )
      .expect(200);
    const created = serverBackupSchema.parse((await api.post("/api/backups").expect(201)).body);
    expect(created.boardCount).toBe(1);

    const { backups } = serverBackupListSchema.parse((await api.get("/api/backups").expect(200)).body);
    expect(backups.map((b) => b.id)).toEqual([created.id]);

    const response = await download(`/api/backups/${created.id}/download`);
    expect(response.headers["content-disposition"]).toMatch(/attachment; filename="?trazo-backup-\d{4}-\d{2}-\d{2}\.zip"?/);
    const entries = unzipSync(new Uint8Array(response.body as Buffer));
    const manifest = JSON.parse(strFromU8(entries[BACKUP_MANIFEST]!)) as BackupManifest<{ id: string }>;
    expect(manifest.boards.map((b) => b.title)).toEqual(["Plan"]);
    expect(manifest.folders.map((f) => f.id)).toEqual(["f1"]);
    const scene = JSON.parse(strFromU8(entries[manifest.boards[0]!.file]!)) as { elements: { id: string }[] };
    expect(scene.elements.map((e) => e.id)).toEqual(["1"]);
  });

  it("keeps the last backups only", async () => {
    await api.push(pushBody({ boards: [board("b1")] })).expect(200);
    const service = testApp.app.get(BackupsService);
    const me = (await api.get("/api/me").expect(200)).body as { id: string };
    for (let i = 0; i < BACKUPS_KEPT + 2; i += 1) await service.create(me.id, Date.now() + i * 1000);
    const { backups } = serverBackupListSchema.parse((await api.get("/api/backups").expect(200)).body);
    expect(backups).toHaveLength(BACKUPS_KEPT);
  });

  it("backs up each synced user once a week", async () => {
    await api.push(pushBody({ boards: [board("b1")] })).expect(200);
    const service = testApp.app.get(BackupsService);
    const now = Date.now();
    await service.runDue(now);
    const count = async () => serverBackupListSchema.parse((await api.get("/api/backups").expect(200)).body).backups.length;
    expect(await count()).toBe(1);
    await service.runDue(now + BACKUP_INTERVAL_MS / 2);
    expect(await count()).toBe(1);
    await service.runDue(now + BACKUP_INTERVAL_MS + 1000);
    expect(await count()).toBe(2);
  });

  it("does not let another user download a backup", async () => {
    await api.push(pushBody({ boards: [board("b1")] })).expect(200);
    const created = serverBackupSchema.parse((await api.post("/api/backups").expect(201)).body);
    const intruder = client(testApp.app, await signInAsTestUser(testApp.app, `i-${crypto.randomUUID().slice(0, 8)}`));
    await intruder.get(`/api/backups/${created.id}/download`).expect(404);
    expect((await intruder.get("/api/backups").expect(200)).body).toEqual({ backups: [] });
  });

  it("requires a session", async () => {
    await request(testApp.app.getHttpServer()).get("/api/backups").expect(401);
    await request(testApp.app.getHttpServer()).post("/api/backups").set("Origin", TEST_ORIGIN).expect(401);
  });
});
