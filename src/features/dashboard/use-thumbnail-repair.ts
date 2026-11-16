import { useEffect } from "react";

import { getSceneRecord } from "@/lib/db/boards";
import { getFileRecords } from "@/lib/db/files";
import { clearThumbnail, putThumbnail } from "@/lib/db/thumbnails";
import type { Board } from "@/lib/db/types";
import { binaryFilesMap, toBinaryFiles } from "@/lib/excalidraw/scene-utils";

/** Per session: a board whose thumbnail fails to render isn't retried in a loop. */
const attempted = new Set<string>();
const MAX_PER_RUN = 12;

export function isThumbnailStale(board: Board): boolean {
  return board.deletedAt === null && board.sceneHash !== 0 && board.thumbnailHash !== board.sceneHash;
}

/**
 * Self-healing thumbnails: boards whose thumbnail is missing or outdated (tab
 * closed before it rendered, imports, old backups) get one rendered in the
 * background. Excalidraw is only loaded when there is something to repair.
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
          const blob = await adapter.renderThumbnail(scene.elements, scene.appState, files);
          await putThumbnail(boardId, blob, Number(hash), scene.appState.viewBackgroundColor);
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
