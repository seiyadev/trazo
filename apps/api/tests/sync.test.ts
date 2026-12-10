import { pullResponseSchema, pushResponseSchema } from "@trazo/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SyncService } from "../src/sync/sync.service.js";
import { createTestApp, signInAsTestUser, type TestApp } from "./helpers.js";
import { board, client, element, folder, pushBody, stamp, tag } from "./sync-fixtures.js";

describe("sync", () => {
  let testApp: TestApp;
  let api: ReturnType<typeof client>;
  let other: ReturnType<typeof client>;

  beforeAll(async () => {
    testApp = await createTestApp({ E2E_TEST_AUTH: "1" });
  });

  afterAll(() => testApp.close());

  beforeEach(async () => {
    // Un usuario nuevo por prueba: cada una arranca con rev 0 y sin datos.
    api = client(testApp.app, await signInAsTestUser(testApp.app, `u-${crypto.randomUUID().slice(0, 8)}`));
    other = client(testApp.app, await signInAsTestUser(testApp.app, `o-${crypto.randomUUID().slice(0, 8)}`));
  });

  const pullAll = async (c = api, since = 0) => pullResponseSchema.parse((await c.pull({ since }).expect(200)).body);
  const push = async (body: Parameters<typeof pushBody>[0], c = api) => pushResponseSchema.parse((await c.push(pushBody(body)).expect(200)).body);

  it("requires a session", async () => {
    await client(testApp.app, "").pull().expect(401);
  });

  it("round-trips boards, folders, tags and elements", async () => {
    const response = await push({
      folders: [folder("f1")],
      tags: [tag("t1")],
      boards: [board("b1", { folderId: "f1", tagIds: ["t1"] })],
      scenes: [{ boardId: "b1", elements: [element("1", 1), element("2", 1)] }],
    });
    expect(response.rev).toBe(1);
    const page = await pullAll();
    expect(page).toMatchObject({ rev: 1, more: false, reset: false, epoch: response.epoch });
    expect(page.boards.map((b) => b.id)).toEqual(["b1"]);
    expect(page.folders.map((f) => f.id)).toEqual(["f1"]);
    expect(page.tags.map((t) => t.id)).toEqual(["t1"]);
    expect(page.elements.b1?.map((e) => e.id).sort()).toEqual(["1", "2"]);
  });

  it("keeps the winning element and returns the server's version for losers", async () => {
    await push({ boards: [board("b1")], scenes: [{ boardId: "b1", elements: [element("1", 3)] }] });
    const stale = await push({ scenes: [{ boardId: "b1", elements: [element("1", 2)] }] });
    expect(stale.rejected.b1?.[0]).toMatchObject({ id: "1", version: 3 });
    const fresh = await push({ scenes: [{ boardId: "b1", elements: [element("1", 4)] }] });
    expect(fresh.rejected).toEqual({});
    const page = await pullAll();
    expect(page.elements.b1).toEqual([expect.objectContaining({ id: "1", version: 4 })]);
  });

  it("stores deletions as compact tombstones", async () => {
    await push({ boards: [board("b1")], scenes: [{ boardId: "b1", elements: [element("1", 1)] }] });
    await push({ scenes: [{ boardId: "b1", elements: [element("1", 2, { isDeleted: true })] }] });
    const page = await pullAll();
    expect(page.elements.b1).toEqual([{ id: "1", type: "rectangle", version: 2, versionNonce: 10, isDeleted: true, index: "a1" }]);
  });

  it("merges board fields by clock", async () => {
    await push({ boards: [board("b1")] });
    await push({ boards: [board("b1", { title: "Nuevo", clocks: { ...board("b1").clocks, title: stamp(5) } })] });
    await push({ boards: [board("b1", { favoritedAt: 9, clocks: { ...board("b1").clocks, favoritedAt: stamp(6, "dev-b") } })] });
    const [merged] = (await pullAll()).boards;
    expect(merged).toMatchObject({ title: "Nuevo", favoritedAt: 9 });
  });

  it("pulls only what changed after the cursor", async () => {
    const first = await push({ boards: [board("b1")] });
    await push({ boards: [board("b2")] });
    const page = await pullAll(api, first.rev);
    expect(page.boards.map((b) => b.id)).toEqual(["b2"]);
  });

  it("includes the board of elements that changed even if the board did not", async () => {
    await push({ boards: [board("b1")] });
    const { rev } = await push({ boards: [board("b2")] });
    await push({ scenes: [{ boardId: "b1", elements: [element("1", 1, { updated: 500 })] }] });
    const page = await pullAll(api, rev);
    expect(page.boards.map((b) => b.id)).toEqual(["b1"]);
    expect(Object.keys(page.elements)).toEqual(["b1"]);
  });

  it("pages without splitting a rev", async () => {
    await push({ boards: [board("b1")], scenes: [{ boardId: "b1", elements: [element("1", 1), element("2", 1), element("3", 1)] }] });
    await push({ boards: [board("b2")] });
    const first = pullResponseSchema.parse((await api.pull({ since: 0, limit: 2 }).expect(200)).body);
    expect(first.rev).toBe(1);
    expect(first.elements.b1).toHaveLength(3);
    expect(first.more).toBe(true);
    const second = pullResponseSchema.parse((await api.pull({ since: first.rev, limit: 2 }).expect(200)).body);
    expect(second.boards.map((b) => b.id)).toEqual(["b2"]);
    expect(second.more).toBe(false);
  });

  it("asks for a full resync when the epoch changed", async () => {
    await push({ boards: [board("b1")] });
    const page = pullResponseSchema.parse((await api.pull({ since: 7, epoch: "old-epoch" }).expect(200)).body);
    expect(page.reset).toBe(true);
    expect(page.boards.map((b) => b.id)).toEqual(["b1"]);
  });

  it("never mixes accounts, even with the same board ids", async () => {
    await push({ boards: [board("b1", { title: "De A" })], scenes: [{ boardId: "b1", elements: [element("1", 5)] }] });
    await push({ boards: [board("b1", { title: "De B" })], scenes: [{ boardId: "b1", elements: [element("1", 1)] }] }, other);
    expect((await pullAll(other)).boards[0]?.title).toBe("De B");
    expect((await pullAll(other)).elements.b1?.[0]?.version).toBe(1);
    expect((await pullAll()).boards[0]?.title).toBe("De A");
  });

  it("drops elements for boards the user does not have", async () => {
    const response = await push({ scenes: [{ boardId: "ghost", elements: [element("1", 1)] }] });
    expect(response.rejected).toEqual({});
    expect((await pullAll()).elements).toEqual({});
  });

  it("moves boards out of a deleted folder and drops a deleted tag", async () => {
    await push({ folders: [folder("f1")], tags: [tag("t1")], boards: [board("b1", { folderId: "f1", tagIds: ["t1", "t2"] })] });
    const { rev } = await push({ folders: [folder("f1", { deleted: true })], tags: [tag("t1", { deleted: true })] });
    const page = await pullAll(api, rev - 1);
    expect(page.folders[0]).toMatchObject({ id: "f1", deleted: true });
    expect(page.tags[0]).toMatchObject({ id: "t1", deleted: true });
    expect(page.boards[0]).toMatchObject({ id: "b1", folderId: null, tagIds: ["t2"] });
  });

  it("keeps a folder deleted even if a later rename arrives", async () => {
    await push({ folders: [folder("f1", { deleted: true })] });
    await push({ folders: [folder("f1", { name: "Revive", clocks: { name: stamp(99), position: stamp(1) } })] });
    expect((await pullAll()).folders[0]).toMatchObject({ deleted: true });
  });

  it("purges only a board still in the trash with the clock the client saw", async () => {
    const trashed = board("b1", { trashedAt: 5000, clocks: { ...board("b1").clocks, trashedAt: stamp(10) } });
    await push({ boards: [trashed], scenes: [{ boardId: "b1", elements: [element("1", 1)] }] });
    await push({ purges: [{ boardId: "b1", trashedClock: stamp(9) }] });
    expect((await pullAll()).boards.map((b) => b.id)).toEqual(["b1"]);

    const { rev } = await push({ purges: [{ boardId: "b1", trashedClock: stamp(10) }] });
    const page = await pullAll(api, rev - 1);
    expect(page.purged).toEqual(["b1"]);
    expect(page.boards).toEqual([]);
    // Un dispositivo atrasado no revive un tablero borrado.
    await push({ boards: [board("b1", { title: "Zombi" })], scenes: [{ boardId: "b1", elements: [element("2", 1)] }] });
    const again = await pullAll();
    expect(again.boards).toEqual([]);
    expect(again.purged).toEqual(["b1"]);
  });

  it("does not purge a board restored on another device", async () => {
    const trashedClock = stamp(10);
    await push({ boards: [board("b1", { trashedAt: 5000, clocks: { ...board("b1").clocks, trashedAt: trashedClock } })] });
    await push({ boards: [board("b1", { trashedAt: null, clocks: { ...board("b1").clocks, trashedAt: stamp(11, "dev-b") } })] });
    await push({ purges: [{ boardId: "b1", trashedClock }] });
    expect((await pullAll()).boards[0]).toMatchObject({ id: "b1", trashedAt: null });
  });

  it("expires the trash with server time", async () => {
    const day = 24 * 60 * 60 * 1000;
    await push({ boards: [board("old", { trashedAt: Date.now() - 31 * day }), board("new", { trashedAt: Date.now() - day })] });
    await testApp.app.get(SyncService).expireTrash(Date.now(), 30 * day);
    const page = await pullAll();
    expect(page.purged).toEqual(["old"]);
    expect(page.boards.map((b) => b.id)).toEqual(["new"]);
  });

  it("syncs library items and their deletion", async () => {
    const item = { id: "l1", data: { id: "l1", status: "unpublished", elements: [] }, createdAt: 1, deleted: false };
    await push({ library: [item] });
    expect((await pullAll()).library).toEqual([item]);
    await push({ library: [{ ...item, deleted: true }] });
    await push({ library: [item] });
    expect((await pullAll()).library[0]).toMatchObject({ id: "l1", deleted: true });
  });

  it("validates the push body", async () => {
    await api.push({ boards: "nope" } as never).expect(400);
  });
});
