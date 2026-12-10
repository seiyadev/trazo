import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";

import { createBackup, needsBackupReminder, restoreBackup } from "@/lib/backup/backup";
import { parseExcalidrawFile, serializeExcalidrawFile } from "@/lib/backup/excalidraw-file";
import { days } from "@/lib/constants";
import { createBoardFromScene, renameBoard, setFavorite } from "@/lib/db/boards";
import { createFolder } from "@/lib/db/folders";
import { loadLibraryItems, saveLibraryItems } from "@/lib/db/meta";
import { saveBoardScene } from "@/lib/db/scenes";
import { db } from "@/lib/db/schema";
import { createTag } from "@/lib/db/tags";
import type { Board } from "@/lib/db/types";
import type { LibraryItems } from "@/lib/excalidraw/types";

import { fileRecord, imageEl, resetDb, textEl, thumbnailImages } from "./helpers";

beforeEach(resetDb);

async function seed() {
  const folder = await createFolder("Clientes");
  const tag = await createTag("Idea", "purple");
  const board = await createBoardFromScene({
    title: "Diagrama / v1",
    folderId: folder!.id,
    tagIds: [tag!.id],
    elements: [textEl("Hola"), imageEl("img")],
    appState: { viewBackgroundColor: "#fff9db" },
    files: [fileRecord("img", "png-bytes")],
    sceneHash: 99,
    thumbnail: thumbnailImages(),
  });
  await setFavorite(board.id, true);
  await saveLibraryItems([{ id: "lib-1", status: "unpublished", elements: [], created: 1 }] as unknown as LibraryItems);
  return { board: (await db.boards.get(board.id))!, folder: folder!, tag: tag! };
}

describe(".excalidraw files", () => {
  it("round-trips elements, background and files", () => {
    const text = serializeExcalidrawFile({
      elements: [textEl("a"), textEl("gone", { isDeleted: true })],
      appState: { viewBackgroundColor: "#000000" },
      files: [],
    });
    const json = JSON.parse(text);
    expect(json).toMatchObject({ type: "excalidraw", version: 2, appState: { gridSize: 20, gridStep: 5 } });
    const parsed = parseExcalidrawFile(text);
    expect(parsed.elements).toHaveLength(1);
    expect(parsed.appState.viewBackgroundColor).toBe("#000000");
  });

  it("rejects other JSON", () => {
    expect(() => parseExcalidrawFile('{"type":"other"}')).toThrow(
      expect.objectContaining({ code: "file/invalid-excalidraw" }),
    );
  });
});

describe("backup", () => {
  it("zips a manifest, one .excalidraw per board, thumbnails and the library", async () => {
    const { board } = await seed();
    const { blob, boardCount, fileName } = await createBackup(Date.UTC(2026, 10, 16));
    expect(boardCount).toBe(1);
    expect(fileName).toBe("trazo-backup-2026-11-16.zip");
    const entries = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(entries).sort()).toEqual(
      [
        "boards/Diagrama v1--" + board.id + ".excalidraw",
        "library.excalidrawlib",
        "thumbnails/" + board.id + ".png",
        "trazo.json",
      ].sort(),
    );
    const excalidraw = JSON.parse(strFromU8(entries[`boards/Diagrama v1--${board.id}.excalidraw`]));
    expect(Object.keys(excalidraw.files)).toEqual(["img"]);
    expect(excalidraw.files.img.dataURL).toMatch(/^data:image\/png;base64,/);
  });

  it("restores into an empty device with folders, tags, favorites and library", async () => {
    const { board, folder, tag } = await seed();
    const { blob } = await createBackup();
    await resetDb();

    expect(await restoreBackup(blob)).toEqual({ added: 1, updated: 0, skipped: 0 });
    const restored = await db.boards.get(board.id);
    expect(restored).toMatchObject({ title: board.title, folderId: folder.id, tagIds: [tag.id], sceneHash: 99 });
    expect(restored?.favoritedAt).toBe(board.favoritedAt);
    expect(restored?.searchText).toContain("hola");
    expect((await db.scenes.get(board.id))?.fileIds).toEqual(["img"]);
    expect(new TextDecoder().decode((await db.files.get("img"))!.data)).toBe("png-bytes");
    // El respaldo solo trae la miniatura clara: queda pendiente para renderizar ambas.
    expect(await db.thumbnails.get(board.id)).toBeUndefined();
    expect(restored?.thumbnailHash).toBeNull();
    expect(await db.folders.get(folder.id)).toBeDefined();
    expect(await db.tags.get(tag.id)).toBeDefined();
    expect((await loadLibraryItems()).map((item) => item.id)).toEqual(["lib-1"]);
  });

  it("never overwrites newer local work", async () => {
    const { board } = await seed();
    const { blob } = await createBackup();
    await renameBoard(board.id, "Local más nuevo");
    await db.boards.update(board.id, { updatedAt: board.updatedAt + 1000 });
    expect(await restoreBackup(blob)).toEqual({ added: 0, updated: 0, skipped: 1 });
    expect((await db.boards.get(board.id))?.title).toBe("Local más nuevo");

    // Con contenido más viejo se restaura, pero campo por campo gana lo más reciente:
    // el renombrado posterior al respaldo se conserva.
    await db.boards.update(board.id, { updatedAt: board.updatedAt - 1000 });
    expect(await restoreBackup(blob)).toEqual({ added: 0, updated: 1, skipped: 0 });
    const updated = await db.boards.get(board.id);
    expect(updated?.title).toBe("Local más nuevo");
    expect(updated?.thumbnailHash).toBeNull();
    expect(await db.thumbnails.get(board.id)).toBeUndefined();
  });

  it("restores old backups without clocks and merges the scene instead of replacing it", async () => {
    const { board } = await seed();
    const { blob } = await createBackup();
    await saveBoardScene({
      boardId: board.id,
      elements: [...(await db.scenes.get(board.id))!.elements, textEl("después")],
      appState: { viewBackgroundColor: "#fff9db" },
      sceneHash: 1,
      resolveFiles: async () => [],
    });
    await db.boards.update(board.id, { updatedAt: 0 });
    await restoreBackup(blob);
    const texts = (await db.scenes.get(board.id))!.elements.map((element) => (element as { text?: string }).text);
    expect(texts).toContain("después");
    expect(texts).toContain("Hola");
  });

  it("rejects files that aren't trazo backups", async () => {
    await expect(restoreBackup(new Blob(["nope"]))).rejects.toMatchObject({ code: "backup/invalid-zip" });
  });
});

describe("backup reminder", () => {
  const now = Date.UTC(2026, 10, 16);
  const board = (patch: Partial<Board>) => ({ deletedAt: null, createdAt: now, updatedAt: now, ...patch }) as Board;

  it("reminds after the period when boards changed since the last backup", () => {
    expect(needsBackupReminder([board({ createdAt: now - days(20) })], null, now)).toBe(true);
    expect(needsBackupReminder([board({ createdAt: now - days(3) })], null, now)).toBe(false);
    expect(needsBackupReminder([board({ updatedAt: now - days(30) })], now - days(20), now)).toBe(false);
    expect(needsBackupReminder([board({})], now - days(20), now)).toBe(true);
    expect(needsBackupReminder([], null, now)).toBe(false);
  });
});
