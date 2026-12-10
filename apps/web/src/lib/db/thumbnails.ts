import { db } from "@/lib/db/schema";
import type { BoardId, ThumbnailRecord } from "@/lib/db/types";

export const DEFAULT_CANVAS_BACKGROUND = "#ffffff";

/** La miniatura de un tablero renderizada para cada tema. */
export interface ThumbnailImages {
  light: Blob;
  dark: Blob;
}

type ThumbnailBytes = Pick<ThumbnailRecord, "data" | "darkData" | "mimeType">;

/**
 * Lee los bytes antes de abrir la transacción: esperar trabajo ajeno a IndexedDB dentro de una
 * transacción la confirma antes de tiempo.
 */
export async function readThumbnailBytes(images: ThumbnailImages): Promise<ThumbnailBytes> {
  const [data, darkData] = await Promise.all([images.light.arrayBuffer(), images.dark.arrayBuffer()]);
  return { data, darkData, mimeType: images.light.type || "image/png" };
}

/** Guarda una miniatura y la marca como vigente para `sceneHash` (Board.thumbnailHash). */
export async function putThumbnail(
  boardId: BoardId,
  images: ThumbnailImages,
  sceneHash: number,
  background = DEFAULT_CANVAS_BACKGROUND,
): Promise<void> {
  const bytes = await readThumbnailBytes(images);
  await db.transaction("rw", db.boards, db.thumbnails, async () => {
    // El tablero pudo haberse purgado mientras se renderizaba la miniatura.
    if (!(await db.boards.get(boardId))) return;
    await db.thumbnails.put({ boardId, ...bytes, background, sceneHash, updatedAt: Date.now() });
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

/** Borra la miniatura y la marca como pendiente: el dashboard la vuelve a renderizar. */
export async function invalidateThumbnail(boardId: BoardId): Promise<void> {
  await db.transaction("rw", db.boards, db.thumbnails, async () => {
    await db.thumbnails.delete(boardId);
    await db.boards.update(boardId, { thumbnailHash: null });
  });
}

export async function getThumbnailHash(boardId: BoardId): Promise<number | null> {
  return (await db.thumbnails.get(boardId))?.sceneHash ?? null;
}
