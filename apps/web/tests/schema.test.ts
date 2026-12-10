import Dexie from "dexie";
import { describe, expect, it } from "vitest";

import { createDb } from "@/lib/db/schema";

const V1_STORES = {
  boards: "id, folderId, *tagIds, updatedAt, openedAt, favoritedAt, deletedAt",
  scenes: "boardId",
  files: "id, lastRetrieved",
  thumbnails: "boardId",
  folders: "id, order",
  tags: "id",
  meta: "key",
};

const V2_STORES = { tombstones: "[boardId+id], boardId", outbox: "key, seq", syncShadow: "boardId" };

describe("schema", () => {
  it("opens v3 with every table", async () => {
    const db = createDb(`schema-${crypto.randomUUID()}`);
    await db.open();
    expect(db.verno).toBe(3);
    expect(db.tables.map((t) => t.name).sort()).toEqual(
      ["boards", "files", "folders", "meta", "outbox", "scenes", "syncShadow", "tags", "thumbnails", "tombstones"].sort(),
    );
    db.close();
  });

  it("upgrades v1 data with clocks dated to the last change", async () => {
    const name = `schema-${crypto.randomUUID()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores(V1_STORES);
    await v1.open();
    await v1.table("boards").add({ id: "b1", title: "Viejo", folderId: null, tagIds: [], updatedAt: 5000, deletedAt: null });
    await v1.table("folders").add({ id: "f1", name: "Carpeta", order: 1, createdAt: 1000 });
    await v1.table("tags").add({ id: "t1", name: "Idea", color: "purple", createdAt: 2000 });
    v1.close();

    const db = createDb(name);
    await db.open();
    const board = await db.boards.get("b1");
    expect(board?.title).toBe("Viejo");
    expect(board?.clocks.title).toBe("000000000005000:000000:legacy");
    expect(board?.clocks.trashedAt).toBe(board?.clocks.title);
    expect((await db.folders.get("f1"))?.clocks).toEqual({
      name: "000000000001000:000000:legacy",
      position: "000000000001000:000000:legacy",
    });
    expect((await db.tags.get("t1"))?.clocks.color).toBe("000000000002000:000000:legacy");
    expect(await db.outbox.count()).toBe(0);
    db.close();
  });

  it("drops v2 light-only thumbnails so both themes render again", async () => {
    const name = `schema-${crypto.randomUUID()}`;
    const v2 = new Dexie(name);
    v2.version(1).stores(V1_STORES);
    v2.version(2).stores(V2_STORES);
    await v2.open();
    await v2.table("boards").add({ id: "b1", title: "Con foto", sceneHash: 7, thumbnailHash: 7, deletedAt: null });
    await v2.table("thumbnails").add({ boardId: "b1", data: new ArrayBuffer(4), mimeType: "image/png", sceneHash: 7 });
    v2.close();

    const db = createDb(name);
    await db.open();
    expect(await db.thumbnails.count()).toBe(0);
    expect(await db.boards.get("b1")).toMatchObject({ title: "Con foto", sceneHash: 7, thumbnailHash: null });
    expect(await db.outbox.count()).toBe(0);
    db.close();
  });
});
