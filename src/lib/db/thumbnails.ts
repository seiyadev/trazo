import { db } from "@/lib/db/schema";
import type { BoardId } from "@/lib/db/types";

export const DEFAULT_CANVAS_BACKGROUND = "#ffffff";

/** Guarda una miniatura y la marca como vigente para `sceneHash` (Board.thumbnailHash). */
export async function putThumbnail(
  boardId: BoardId,
  blob: Blob,
  sceneHash: number,
  background = DEFAULT_CANVAS_BACKGROUND,
): Promise<void> {
  // Leer primero los bytes: esperar trabajo ajeno a IndexedDB dentro de una transacción la confirma antes de tiempo.
  const data = await blob.arrayBuffer();
  await db.transaction("rw", db.boards, db.thumbnails, async () => {
    // El tablero pudo haberse purgado mientras se renderizaba la miniatura.
    if (!(await db.boards.get(boardId))) return;
    await db.thumbnails.put({
      boardId,
      data,
      mimeType: blob.type || "image/png",
      background,
      sceneHash,
      updatedAt: Date.now(),
    });
    await db.boards.update(boardId, { thumbnailHash: sceneHash });
  });
}

/** Tablero vacío: sin miniatura, pero al día para este sceneHash. */
export async function clearThumbnail(boardId: BoardId, sceneHash: number): Promise<void> {
  await db.transaction("rw", db.boards, db.thumbnails, async () => {
    await db.thumbnails.delete(boardId);
    if (await db.boards.get(boardId)) await db.boards.update(boardId, { thumbnailHash: sceneHash });
  });
}

export async function getThumbnailHash(boardId: BoardId): Promise<number | null> {
  return (await db.thumbnails.get(boardId))?.sceneHash ?? null;
}
