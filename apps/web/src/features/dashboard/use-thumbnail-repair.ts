import { useEffect } from "react";

import { getSceneRecord } from "@/lib/db/boards";
import { getFileRecords } from "@/lib/db/files";
import { clearThumbnail, putThumbnail } from "@/lib/db/thumbnails";
import type { Board } from "@/lib/db/types";
import { binaryFilesMap, toBinaryFiles } from "@/lib/excalidraw/scene-utils";

/** Por sesión: un tablero cuya miniatura falla al renderizarse no se reintenta en bucle. */
const attempted = new Set<string>();
const MAX_PER_RUN = 12;

export function isThumbnailStale(board: Board): boolean {
  return board.deletedAt === null && board.sceneHash !== 0 && board.thumbnailHash !== board.sceneHash;
}

/**
 * Miniaturas autorreparables: los tableros cuya miniatura falta o está
 * desactualizada (pestaña cerrada antes de renderizarla, importaciones,
 * respaldos antiguos) reciben una renderizada en segundo plano. Excalidraw solo
 * se carga cuando hay algo que reparar.
 */
export function useThumbnailRepair(boards: readonly Board[] | undefined) {
  const stale = (boards ?? []).filter((board) => isThumbnailStale(board) && !attempted.has(`${board.id}:${board.sceneHash}`));
  const key = stale.map((board) => `${board.id}:${board.sceneHash}`).join(",");

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const queue = key.split(",").slice(0, MAX_PER_RUN);
    const timer = setTimeout(async () => {
      const adapter = await import("@/lib/excalidraw/adapter");
      for (const item of queue) {
        if (cancelled) return;
        if (attempted.has(item)) continue;
        attempted.add(item);
        const [boardId, hash] = item.split(":");
        try {
          const scene = await getSceneRecord(boardId);
          if (!scene) continue;
          if (scene.elements.length === 0) {
            await clearThumbnail(boardId, Number(hash));
            continue;
          }
          const files = binaryFilesMap(await toBinaryFiles(await getFileRecords(scene.fileIds)));
          const images = await adapter.renderThumbnail(scene.elements, scene.appState, files);
          await putThumbnail(boardId, images, Number(hash), scene.appState.viewBackgroundColor);
        } catch (error) {
          console.warn("[trazo] thumbnail repair failed", boardId, error);
        }
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);
}
