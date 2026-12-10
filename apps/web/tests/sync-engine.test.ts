import { BOARD_FIELDS, encodeStamp, type SyncBoard } from "@trazo/shared";
import { beforeEach, describe, expect, it } from "vitest";

import {
  createBoard,
  createBoardFromScene,
  purgeBoards,
  renameBoard,
  restoreBoard,
  trashBoard,
} from "@/lib/db/boards";
import { createFolder, deleteFolder } from "@/lib/db/folders";
import { getMeta, loadLibraryItems, saveLibraryFromEditor, saveLibraryItems } from "@/lib/db/meta";
import { saveBoardScene } from "@/lib/db/scenes";
import { db } from "@/lib/db/schema";
import { createTag } from "@/lib/db/tags";
import type { LibraryItems } from "@/lib/excalidraw/types";
import { subscribe, type SyncMessage } from "@/lib/sync/channel";
import { pushBeforeHide, runSync } from "@/lib/sync/engine";
import { outboxKey } from "@/lib/sync/local-writes";
import { KEEPALIVE_MAX_BYTES } from "@/lib/sync/push";
import { applyPullPage } from "@/lib/sync/pull";
import { prepareSync, pruneTombstones, resetSyncState, TOMBSTONE_RETENTION_MS, wipeLocalData } from "@/lib/sync/state";

import { fileRecord, imageEl, resetDb, textEl } from "./helpers";
import { FakeSyncServer } from "./sync-fake-server";

const USER = "user-1";
const stamp = (ms: number, device = "other") => encodeStamp(ms, 0, device);

function remoteBoard(id: string, overrides: Partial<SyncBoard> = {}): SyncBoard {
  return {
    id,
    title: `Remoto ${id}`,
    folderId: null,
    tagIds: [],
    favoritedAt: null,
    trashedAt: null,
    createdAt: 1000,
    contentUpdatedAt: 1000,
    appState: {},
    clocks: Object.fromEntries(BOARD_FIELDS.map((field) => [field, stamp(Date.now() + 60_000)])) as SyncBoard["clocks"],
    ...overrides,
  };
}

const pendingFileKeys = () => db.outbox.where("key").startsWith(outboxKey("file", "")).primaryKeys();

const sceneElements = async (boardId: string) => (await db.scenes.get(boardId))?.elements ?? [];

/** Versión editada de un elemento de prueba (los tipos de Excalidraw no admiten `text` en todos). */
const edit = (element: ReturnType<typeof textEl>, patch: Record<string, unknown>) =>
  ({ ...element, ...patch }) as ReturnType<typeof textEl>;

async function save(boardId: string, elements: ReturnType<typeof textEl>[], deleted: ReturnType<typeof textEl>[] = []) {
  await saveBoardScene({ boardId, elements, deleted, appState: {}, sceneHash: 1, resolveFiles: async () => [] });
}

describe("sync engine", () => {
  let server: FakeSyncServer;

  beforeEach(async () => {
    await resetDb();
    server = new FakeSyncServer();
  });

  async function signIn(user = USER) {
    expect(await prepareSync(user)).toBe("ready");
  }

  it("uploads everything local on the first sync and empties the outbox", async () => {
    const folder = await createFolder("Clientes");
    const tag = await createTag("Idea", "purple");
    const board = await createBoard({ title: "Plan", folderId: folder!.id, tagIds: [tag!.id] });
    await save(board.id, [textEl("Hola", { index: "a0" })]);
    await saveLibraryItems([{ id: "lib-1", status: "unpublished", elements: [], created: 1 }] as unknown as LibraryItems);
    await signIn();

    await runSync(server);
    expect(server.boards.get(board.id)?.value).toMatchObject({ title: "Plan", folderId: folder!.id, tagIds: [tag!.id] });
    expect(server.folders.has(folder!.id)).toBe(true);
    expect(server.tags.has(tag!.id)).toBe(true);
    expect(server.library.has("lib-1")).toBe(true);
    expect([...(server.elements.get(board.id)?.values() ?? [])].map((row) => row.value.text)).toEqual(["Hola"]);
    expect(await db.outbox.count()).toBe(0);
    expect((await getMeta("sync"))?.epoch).toBe(server.epoch);
  });

  it("only pushes elements that changed since the server acknowledged them", async () => {
    await signIn();
    const board = await createBoard();
    const a = textEl("a", { index: "a0" });
    const b = textEl("b", { index: "a1" });
    await save(board.id, [a, b]);
    await runSync(server);
    await save(board.id, [a, { ...b, version: 2, versionNonce: 77 }]);
    await runSync(server);
    const last = server.pushes.at(-1)!;
    expect(last.scenes[0]!.elements.map((element) => element.id)).toEqual([b.id]);
  });

  it("propagates deletions as tombstones", async () => {
    await signIn();
    const board = await createBoard();
    const a = textEl("a", { index: "a0" });
    await save(board.id, [a]);
    await runSync(server);
    await save(board.id, [], [{ ...a, isDeleted: true, version: 2 }]);
    expect(await sceneElements(board.id)).toEqual([]);
    await runSync(server);
    expect(server.elementOf(board.id, a.id)).toMatchObject({ isDeleted: true, version: 2 });
    expect((await db.tombstones.get([board.id, a.id]))?.ackedAt).not.toBeNull();
  });

  it("brings boards and elements made on another device", async () => {
    await signIn();
    const messages: SyncMessage[] = [];
    const stop = subscribe((message) => messages.push(message));
    await server.remotePush({
      boards: [remoteBoard("rb", { appState: { viewBackgroundColor: "#ffc9c9" } })],
      scenes: [{ boardId: "rb", elements: [{ ...textEl("remoto", { index: "a0" }), updated: 5000 } as never] }],
    });
    await runSync(server);
    stop();
    const board = await db.boards.get("rb");
    expect(board).toMatchObject({ title: "Remoto rb", openedAt: 0, updatedAt: 5000 });
    expect(board?.searchText).toContain("remoto");
    expect((await db.scenes.get("rb"))?.appState).toEqual({ viewBackgroundColor: "#ffc9c9" });
    expect(await sceneElements("rb")).toHaveLength(1);
    expect(messages).toContainEqual({ type: "scene-changed", boardId: "rb" });
    // Lo que llegó del servidor no vuelve a subirse.
    expect(await db.outbox.count()).toBe(0);
  });

  it("keeps the newest version of each element on both sides", async () => {
    await signIn();
    const board = await createBoard();
    const shared = textEl("v1", { index: "a0" });
    const mine = textEl("mío", { index: "a1" });
    await save(board.id, [shared, mine]);
    await runSync(server);

    await server.remotePush({
      boards: [remoteBoard(board.id)],
      scenes: [{ boardId: board.id, elements: [{ ...shared, text: "remoto v3", version: 3 } as never] }],
    });
    await save(board.id, [shared, edit(mine, { text: "mío v2", version: 2 })]);
    await runSync(server);

    const texts = (await sceneElements(board.id)).map((element) => (element as { text?: string }).text);
    expect(texts).toEqual(["remoto v3", "mío v2"]);
    expect(server.elementOf(board.id, mine.id)).toMatchObject({ version: 2 });
  });

  it("adopts the server's version when a push loses", async () => {
    await signIn();
    const board = await createBoard();
    const element = textEl("base", { index: "a0" });
    await save(board.id, [element]);
    await runSync(server);
    await server.remotePush({ boards: [remoteBoard(board.id)], scenes: [{ boardId: board.id, elements: [{ ...element, text: "ganador", version: 5 } as never] }] });
    // Edición local sobre una versión vieja: pierde en el servidor y vuelve en `rejected`.
    await save(board.id, [edit(element, { text: "perdedor", version: 2 })]);
    await runSync(server);
    expect((await sceneElements(board.id)).map((e) => (e as { text?: string }).text)).toEqual(["ganador"]);
  });

  it("a late save never drops elements that arrived by sync", async () => {
    await signIn();
    const board = await createBoard();
    const local = textEl("local", { index: "a0" });
    await save(board.id, [local]);
    await runSync(server);
    await server.remotePush({ boards: [remoteBoard(board.id)], scenes: [{ boardId: board.id, elements: [textEl("nuevo", { index: "a1" }) as never] }] });
    await runSync(server);
    // El editor todavía no conocía el elemento remoto: su guardado lo conserva.
    await save(board.id, [edit(local, { version: 2, text: "local v2" })]);
    expect((await sceneElements(board.id)).map((e) => (e as { text?: string }).text)).toEqual(["local v2", "nuevo"]);
  });

  it("merges board fields by clock", async () => {
    await signIn();
    const board = await createBoard({ title: "Antes" });
    await runSync(server);
    await renameBoard(board.id, "Local");
    const remote = server.boards.get(board.id)!.value;
    await server.remotePush({
      boards: [{ ...remote, favoritedAt: 99, clocks: { ...remote.clocks, favoritedAt: stamp(Date.now() + 120_000) } }],
    });
    await runSync(server);
    expect(await db.boards.get(board.id)).toMatchObject({ title: "Local", favoritedAt: 99 });
    expect(server.boards.get(board.id)?.value).toMatchObject({ title: "Local", favoritedAt: 99 });
  });

  it("purges conditionally: a restore on another device wins", async () => {
    await signIn();
    const board = await createBoard();
    await trashBoard(board.id);
    await runSync(server);
    const trashed = server.boards.get(board.id)!.value;
    // Otro dispositivo lo restaura después.
    await server.remotePush({ boards: [{ ...trashed, trashedAt: null, clocks: { ...trashed.clocks, trashedAt: stamp(Date.now() + 120_000) } }] });
    await purgeBoards([board.id]);
    expect(await db.boards.get(board.id)).toBeUndefined();
    await runSync(server);
    expect(server.boards.has(board.id)).toBe(true);
    expect(await db.boards.get(board.id)).toMatchObject({ deletedAt: null });
  });

  it("applies purges from another device, deferring open boards", async () => {
    await signIn();
    const kept = await createBoard();
    const gone = await createBoard();
    await trashBoard(gone.id);
    await trashBoard(kept.id);
    await runSync(server);
    await server.remotePush({
      purges: [
        { boardId: gone.id, trashedClock: server.boards.get(gone.id)!.value.clocks.trashedAt },
        { boardId: kept.id, trashedClock: server.boards.get(kept.id)!.value.clocks.trashedAt },
      ],
    });
    const page = await server.pull({ epoch: server.epoch, since: (await getMeta("sync"))!.cursor });
    await applyPullPage(page, new Set([kept.id]));
    expect(await db.boards.get(gone.id)).toBeUndefined();
    expect(await db.boards.get(kept.id)).toBeDefined();
    expect(await getMeta("pendingPurges")).toEqual([kept.id]);
    await runSync(server);
    expect(await db.boards.get(kept.id)).toBeUndefined();
    expect(await getMeta("pendingPurges")).toEqual([]);
  });

  it("restores trashed boards across devices", async () => {
    await signIn();
    const board = await createBoard();
    await trashBoard(board.id);
    await runSync(server);
    await restoreBoard(board.id);
    await runSync(server);
    expect(server.boards.get(board.id)?.value.trashedAt).toBeNull();
  });

  it("deletes folders everywhere and keeps their boards", async () => {
    await signIn();
    const folder = await createFolder("Temporal");
    const board = await createBoard({ folderId: folder!.id });
    await runSync(server);
    await deleteFolder(folder!.id);
    await runSync(server);
    expect(server.folders.get(folder!.id)?.value.deleted).toBe(true);
    expect(server.boards.get(board.id)?.value.folderId).toBeNull();
  });

  it("removes folders deleted on another device", async () => {
    await signIn();
    const folder = await createFolder("Remota");
    await runSync(server);
    const remote = server.folders.get(folder!.id)!.value;
    await server.remotePush({ folders: [{ ...remote, deleted: true }] });
    await runSync(server);
    expect(await db.folders.get(folder!.id)).toBeUndefined();
  });

  it("syncs the library without letting a stale editor delete new items", async () => {
    await signIn();
    const item = (id: string) => ({ id, status: "unpublished", elements: [], created: 1 }) as unknown as LibraryItems[number];
    await saveLibraryItems([item("a")]);
    await runSync(server);
    await server.remotePush({ library: [{ id: "b", data: item("b") as never, createdAt: 1, deleted: false }] });
    await runSync(server);
    expect((await loadLibraryItems()).map((i) => i.id).sort()).toEqual(["a", "b"]);

    // Un editor que cargó solo "a" y luego la quitó: "b" (que no conocía) se conserva.
    await saveLibraryFromEditor(new Set(["a"]), []);
    expect((await loadLibraryItems()).map((i) => i.id)).toEqual(["b"]);
    await runSync(server);
    expect(server.library.get("a")?.value.deleted).toBe(true);
  });

  it("uploads images the server asks for and downloads the ones it lacks locally", async () => {
    await signIn();
    const board = await createBoardFromScene({
      title: "Foto",
      elements: [imageEl("img-1")],
      appState: {},
      files: [fileRecord("img-1", "png")],
      sceneHash: 1,
    });
    await runSync(server);
    expect(server.files.has("img-1")).toBe(true);

    server.files.set("img-2", { mimeType: "image/png", data: new TextEncoder().encode("remote").buffer });
    await server.remotePush({ boards: [remoteBoard(board.id)], scenes: [{ boardId: board.id, elements: [imageEl("img-2") as never] }] });
    await runSync(server);
    expect(new TextDecoder().decode((await db.files.get("img-2"))!.data)).toBe("remote");
  });

  it("keeps syncing when one image is rejected and retries it on the next pass", async () => {
    await signIn();
    await createBoardFromScene({
      title: "Fotos",
      elements: [imageEl("img-ok"), imageEl("img-bad")],
      appState: {},
      files: [fileRecord("img-ok"), fileRecord("img-bad")],
      sceneHash: 1,
    });
    server.files.set("img-remote", { mimeType: "image/png", data: new TextEncoder().encode("remote").buffer });
    await server.remotePush({
      boards: [remoteBoard("remote-1")],
      scenes: [{ boardId: "remote-1", elements: [imageEl("img-remote") as never] }],
    });
    server.failPuts.set("img-bad", "storage/upload-failed");

    await expect(runSync(server)).rejects.toMatchObject({ code: "storage/upload-failed" });
    expect(server.files.has("img-ok")).toBe(true);
    expect(server.files.has("img-bad")).toBe(false);
    // La descarga ocurre en la misma pasada aunque una subida haya fallado.
    expect(await db.files.get("img-remote")).toBeDefined();
    expect(await pendingFileKeys()).toEqual([outboxKey("file", "img-bad")]);

    server.failPuts.clear();
    await runSync(server);
    expect(server.files.has("img-bad")).toBe(true);
    expect(await db.outbox.count()).toBe(0);
  });

  it("stops the pass at once when the server is unavailable during an image upload", async () => {
    await signIn();
    await createBoardFromScene({
      title: "Foto",
      elements: [imageEl("img-1"), imageEl("img-2")],
      appState: {},
      files: [fileRecord("img-1"), fileRecord("img-2")],
      sceneHash: 1,
    });
    server.failPuts.set("img-1", "server/unavailable");
    server.failPuts.set("img-2", "server/unavailable");

    await expect(runSync(server)).rejects.toMatchObject({ code: "server/unavailable" });
    expect((await pendingFileKeys()).sort()).toEqual([outboxKey("file", "img-1"), outboxKey("file", "img-2")].sort());
  });

  it("does a full resync when the server epoch changes", async () => {
    await signIn();
    const board = await createBoard({ title: "Sobrevive" });
    await runSync(server);
    const fresh = new FakeSyncServer();
    fresh.epoch = "epoch-2";
    await runSync(fresh);
    expect(fresh.boards.get(board.id)?.value.title).toBe("Sobrevive");
    expect((await getMeta("sync"))?.epoch).toBe("epoch-2");
  });

  it("pushes before hiding with keepalive when the batch fits", async () => {
    await signIn();
    const board = await createBoard({ title: "Antes de cerrar" });
    await runSync(server);
    await save(board.id, [textEl("último trazo", { index: "a0" })]);

    await pushBeforeHide(server);
    expect(server.keepalive.at(-1)).toBe(true);
    expect(server.pushes.at(-1)!.scenes[0]!.elements.map((element) => element.text)).toEqual(["último trazo"]);
    expect(await db.outbox.count()).toBe(0);
    // Solo sube: no hay pull ni otra pasada.
    expect(server.pushes).toHaveLength(2);
  });

  it("sends a batch too big for keepalive as a normal request", async () => {
    await signIn();
    const board = await createBoard();
    await runSync(server);
    await save(board.id, [textEl("x".repeat(KEEPALIVE_MAX_BYTES), { index: "a0" })]);

    await pushBeforeHide(server);
    expect(server.keepalive.at(-1)).toBe(false);
    expect(await db.outbox.count()).toBe(0);
  });

  it("regular passes never use keepalive", async () => {
    await signIn();
    await createBoard();
    await runSync(server);
    expect(server.keepalive.every((keepalive) => !keepalive)).toBe(true);
  });

  it("keeps working offline and catches up later", async () => {
    await signIn();
    server.offline = true;
    const board = await createBoard({ title: "Sin red" });
    await expect(runSync(server)).rejects.toMatchObject({ code: "network/offline" });
    expect(await db.outbox.count()).toBeGreaterThan(0);
    server.offline = false;
    await runSync(server);
    expect(server.boards.get(board.id)?.value.title).toBe("Sin red");
  });
});

describe("sync state", () => {
  beforeEach(resetDb);

  it("asks before mixing another account's data", async () => {
    await prepareSync("a");
    await createBoard();
    await resetSyncState();
    expect(await getMeta("sync")).toBeUndefined();
    expect(await prepareSync("b")).toBe("different-user");
    expect(await prepareSync("a")).toBe("ready");
    expect(await db.outbox.count()).toBeGreaterThan(0);
  });

  it("wipes local data on request", async () => {
    await createBoard();
    await saveLibraryItems([{ id: "x", status: "unpublished", elements: [], created: 1 }] as unknown as LibraryItems);
    await wipeLocalData();
    expect(await db.boards.count()).toBe(0);
    expect(await loadLibraryItems()).toEqual([]);
    expect(await prepareSync("b")).toBe("ready");
  });

  it("prunes old acknowledged tombstones, and unsynced ones only without an account", async () => {
    const old = Date.now() - TOMBSTONE_RETENTION_MS - 1000;
    const element = { id: "x", type: "text", version: 2, versionNonce: 1, isDeleted: true };
    const seed = () =>
      db.tombstones.bulkPut([
        { boardId: "b", id: "acked", element, deletedAt: old, ackedAt: old },
        { boardId: "b", id: "pending", element, deletedAt: old, ackedAt: null },
      ]);
    await seed();
    expect(await pruneTombstones()).toBe(2);

    await prepareSync("a");
    await seed();
    // Con cuenta, una lápida sin confirmar todavía tiene que llegar al servidor.
    expect(await pruneTombstones()).toBe(1);
    expect((await db.tombstones.toArray()).map((record) => record.id)).toEqual(["pending"]);
  });
});
