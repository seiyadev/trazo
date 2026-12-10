import { beforeEach, describe, expect, it } from "vitest";

import { useLocaleStore } from "@/i18n";
import { days, TRASH_RETENTION_DAYS } from "@/lib/constants";
import {
  createBoard,
  createBoardFromScene,
  duplicateBoard,
  emptyTrash,
  moveBoardToFolder,
  purgeBoards,
  purgeExpiredTrash,
  renameBoard,
  restoreBoard,
  setFavorite,
  toggleBoardTag,
  trashBoard,
} from "@/lib/db/boards";
import { collectGarbageFiles } from "@/lib/db/files";
import { loadBoardScene, saveBoardScene } from "@/lib/db/scenes";
import { db } from "@/lib/db/schema";

import { decodeBytes, fileRecord, freedrawEl, imageEl, resetDb, textEl, thumbnailImages } from "./helpers";

beforeEach(resetDb);

describe("boards repository", () => {
  it("creates a board with an empty scene", async () => {
    const board = await createBoard({ title: "  Mi   tablero " });
    expect(board.title).toBe("Mi tablero");
    expect(board.deletedAt).toBeNull();
    const scene = await db.scenes.get(board.id);
    expect(scene).toMatchObject({ elements: [], fileIds: [], viewport: null });
  });

  it("falls back to the default title", async () => {
    expect((await createBoard({ title: "   " })).title).toBe("Sin título");
  });

  it("renames and keeps the scene text searchable", async () => {
    const board = await createBoard();
    await saveBoardScene({
      boardId: board.id,
      elements: [textEl("Arquitectura")],
      appState: {},
      sceneHash: 1,
      resolveFiles: async () => [],
    });
    await renameBoard(board.id, "Plan Q4");
    const updated = await db.boards.get(board.id);
    expect(updated?.title).toBe("Plan Q4");
    expect(updated?.searchText).toContain("plan q4");
    expect(updated?.searchText).toContain("arquitectura");
  });

  it("favorites, moves and tags", async () => {
    const board = await createBoard();
    await setFavorite(board.id, true);
    await moveBoardToFolder(board.id, "folder-1");
    await toggleBoardTag(board.id, "t1");
    await toggleBoardTag(board.id, "t2");
    await toggleBoardTag(board.id, "t1");
    const updated = await db.boards.get(board.id);
    expect(updated?.favoritedAt).toBeTypeOf("number");
    expect(updated?.folderId).toBe("folder-1");
    expect(updated?.tagIds).toEqual(["t2"]);
    await setFavorite(board.id, false);
    expect((await db.boards.get(board.id))?.favoritedAt).toBeNull();
  });

  it("duplicates scene and thumbnail, sharing files", async () => {
    const board = await createBoardFromScene({
      title: "Original",
      elements: [imageEl("img-1")],
      appState: { viewBackgroundColor: "#fff" },
      files: [fileRecord("img-1")],
      sceneHash: 42,
      thumbnail: thumbnailImages(),
    });
    const copy = await duplicateBoard(board.id);
    expect(copy?.title).toBe("Original (copia)");

    useLocaleStore.setState({ locale: "en-US" });
    expect((await duplicateBoard(board.id))?.title).toBe("Original (copy)");
    expect((await createBoard()).title).toBe("Untitled");
    useLocaleStore.setState({ locale: "es-MX" });
    expect((await db.scenes.get(copy!.id))?.fileIds).toEqual(["img-1"]);
    const thumbnail = await db.thumbnails.get(copy!.id);
    expect(decodeBytes(thumbnail?.data)).toBe("light-png");
    expect(decodeBytes(thumbnail?.darkData)).toBe("dark-png");
    expect(await db.files.count()).toBe(1);
  });
});

describe("scenes", () => {
  it("saves elements, writes only missing files, updates metadata", async () => {
    const board = await createBoard({ title: "Notas" });
    await db.files.put(fileRecord("stored"));
    const requested: string[][] = [];

    const result = await saveBoardScene({
      boardId: board.id,
      elements: [imageEl("stored"), imageEl("new"), freedrawEl(), textEl("Café")],
      appState: { gridModeEnabled: true },
      sceneHash: 7,
      viewport: { scrollX: 10, scrollY: 20, zoom: 1.5 },
      resolveFiles: async (ids) => {
        requested.push(ids);
        return ids.map((id) => fileRecord(id));
      },
    });

    expect(requested).toEqual([["new"]]);
    expect(result).toEqual({ freedrawCount: 1, savedFiles: 1 });
    const loaded = await loadBoardScene(board.id);
    expect(loaded?.scene.fileIds.sort()).toEqual(["new", "stored"]);
    expect(loaded?.files).toHaveLength(2);
    expect(loaded?.scene.viewport).toEqual({ scrollX: 10, scrollY: 20, zoom: 1.5 });
    const updated = await db.boards.get(board.id);
    expect(updated).toMatchObject({ sceneHash: 7, freedrawCount: 1 });
    expect(updated?.searchText).toContain("cafe");
  });

  it("keeps the previous viewport when none is given", async () => {
    const board = await createBoard();
    const base = { boardId: board.id, elements: [], appState: {}, sceneHash: 1, resolveFiles: async () => [] };
    await saveBoardScene({ ...base, viewport: { scrollX: 1, scrollY: 2, zoom: 1 } });
    await saveBoardScene({ ...base, sceneHash: 2 });
    expect((await db.scenes.get(board.id))?.viewport).toEqual({ scrollX: 1, scrollY: 2, zoom: 1 });
  });
});

describe("trash and garbage collection", () => {
  it("trashes, restores and empties the trash", async () => {
    const a = await createBoard();
    const b = await createBoard();
    await trashBoard(a.id);
    await trashBoard(b.id);
    await restoreBoard(b.id);
    expect((await db.boards.get(b.id))?.deletedAt).toBeNull();
    expect(await emptyTrash()).toBe(1);
    expect(await db.boards.get(a.id)).toBeUndefined();
    expect(await db.scenes.get(a.id)).toBeUndefined();
  });

  it("purges only boards trashed longer than the retention", async () => {
    const old = await createBoard();
    const recent = await createBoard();
    const now = Date.now();
    await db.boards.update(old.id, { deletedAt: now - days(TRASH_RETENTION_DAYS + 1) });
    await db.boards.update(recent.id, { deletedAt: now - days(1) });
    expect(await purgeExpiredTrash(now)).toBe(1);
    expect(await db.boards.get(old.id)).toBeUndefined();
    expect(await db.boards.get(recent.id)).toBeDefined();
  });

  it("deletes files no scene references, keeps shared ones", async () => {
    const files = [fileRecord("shared"), fileRecord("only-a")];
    const a = await createBoardFromScene({
      title: "A",
      elements: [imageEl("shared"), imageEl("only-a")],
      appState: {},
      files,
      sceneHash: 1,
    });
    await createBoardFromScene({ title: "B", elements: [imageEl("shared")], appState: {}, files, sceneHash: 2 });
    await db.files.put(fileRecord("orphan"));

    expect(await collectGarbageFiles()).toBe(1);
    await purgeBoards([a.id]);
    expect((await db.files.toCollection().primaryKeys()).sort()).toEqual(["shared"]);
  });
});
