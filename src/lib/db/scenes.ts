import { db } from "@/lib/db/schema";
import type { BoardId, FileRecord, PersistedAppState, SceneRecord, Viewport } from "@/lib/db/types";
import type { ExcalidrawElement } from "@/lib/excalidraw/types";
import { buildSearchText, collectFileIds, countFreedraw } from "@/lib/search";

export interface LoadedScene {
  scene: SceneRecord;
  files: FileRecord[];
}

/** Scene + every referenced image, read in one transaction. */
export async function loadBoardScene(boardId: BoardId): Promise<LoadedScene | null> {
  return db.transaction("rw", db.scenes, db.files, async () => {
    const scene = await db.scenes.get(boardId);
    if (!scene) return null;
    const files = (await db.files.bulkGet(scene.fileIds)).filter(
      (file): file is FileRecord => file !== undefined,
    );
    const now = Date.now();
    await db.files.bulkUpdate(files.map((file) => ({ key: file.id, changes: { lastRetrieved: now } })));
    return { scene, files };
  });
}

export interface SaveSceneInput {
  boardId: BoardId;
  /** Non-deleted elements. */
  elements: readonly ExcalidrawElement[];
  appState: PersistedAppState;
  sceneHash: number;
  viewport?: Viewport | null;
  /**
   * Returns the image data for FileIds missing from the database. Called inside
   * the save so files that vanished (GC from another tab) are written back.
   */
  resolveFiles: (missingIds: string[]) => Promise<FileRecord[]>;
}

export interface SaveSceneResult {
  freedrawCount: number;
  savedFiles: number;
}

export async function saveBoardScene(input: SaveSceneInput): Promise<SaveSceneResult> {
  const fileIds = collectFileIds(input.elements);
  const freedrawCount = countFreedraw(input.elements);

  // Resolve missing files before the transaction: dataURL → Blob conversion is
  // async work that must not run inside an IndexedDB transaction.
  const stored = fileIds.length ? await db.files.where("id").anyOf(fileIds).primaryKeys() : [];
  const missing = fileIds.filter((id) => !stored.includes(id));
  const newFiles = missing.length ? await input.resolveFiles(missing) : [];

  await db.transaction("rw", db.boards, db.scenes, db.files, async () => {
    const board = await db.boards.get(input.boardId);
    if (!board) return;
    const previous = await db.scenes.get(input.boardId);
    await db.scenes.put({
      boardId: input.boardId,
      elements: input.elements,
      appState: input.appState,
      viewport: input.viewport === undefined ? (previous?.viewport ?? null) : input.viewport,
      fileIds,
    });
    if (newFiles.length) await db.files.bulkPut(newFiles);
    await db.boards.update(input.boardId, {
      updatedAt: Date.now(),
      sceneHash: input.sceneHash,
      freedrawCount,
      searchText: buildSearchText(board.title, input.elements),
    });
  });

  return { freedrawCount, savedFiles: newFiles.length };
}

export async function saveViewport(boardId: BoardId, viewport: Viewport): Promise<void> {
  await db.scenes.update(boardId, { viewport });
}
