import { db } from "@/lib/db/schema";
import type { BoardId } from "@/lib/db/types";

export const DEFAULT_CANVAS_BACKGROUND = "#ffffff";

/** Stores a thumbnail and marks it current for `sceneHash` (Board.thumbnailHash). */
export async function putThumbnail(
  boardId: BoardId,
  blob: Blob,
  sceneHash: number,
  background = DEFAULT_CANVAS_BACKGROUND,
): Promise<void> {
  // Read the bytes first: awaiting non-IndexedDB work inside a transaction commits it early.
  const data = await blob.arrayBuffer();
  await db.transaction("rw", db.boards, db.thumbnails, async () => {
    // The board may have been purged while the thumbnail rendered.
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

/** Empty board: no thumbnail, but up to date for this sceneHash. */
export async function clearThumbnail(boardId: BoardId, sceneHash: number): Promise<void> {
  await db.transaction("rw", db.boards, db.thumbnails, async () => {
    await db.thumbnails.delete(boardId);
    if (await db.boards.get(boardId)) await db.boards.update(boardId, { thumbnailHash: sceneHash });
  });
}

export async function getThumbnailHash(boardId: BoardId): Promise<number | null> {
  return (await db.thumbnails.get(boardId))?.sceneHash ?? null;
}
