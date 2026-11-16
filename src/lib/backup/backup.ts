import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

import { safeFileName } from "@/lib/blob";
import { APP_ORIGIN, BACKUP_REMINDER_DAYS, days } from "@/lib/constants";
import { getFileRecords } from "@/lib/db/files";
import { loadLibraryItems, saveLibraryItems, setLastBackupAt } from "@/lib/db/meta";
import { db } from "@/lib/db/schema";
import type { Board, FileRecord, Folder, Tag } from "@/lib/db/types";
import { parseExcalidrawFile, serializeExcalidrawFile } from "@/lib/backup/excalidraw-file";
import { toBinaryFiles, toFileRecords, binaryFilesMap } from "@/lib/excalidraw/scene-utils";
import type { LibraryItems } from "@/lib/excalidraw/types";
import { buildSearchText, collectFileIds } from "@/lib/search";

export const BACKUP_FORMAT = "trazo-backup";
const MANIFEST = "trazo.json";
const LIBRARY = "library.excalidrawlib";

type BoardEntry = Omit<Board, "searchText"> & { file: string; thumbnail?: string };

interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: number;
  origin: string;
  boards: BoardEntry[];
  folders: Folder[];
  tags: Tag[];
  library?: string;
}

export interface BackupResult {
  blob: Blob;
  fileName: string;
  boardCount: number;
}

/**
 * Full backup: one standalone `.excalidraw` per board (images embedded, so each
 * opens in excalidraw.com too), thumbnails, the shape library and a manifest
 * with folders, tags and board metadata. Also the way to move boards between
 * devices (Mac ↔ iPad) while there is no sync.
 */
export async function createBackup(now = Date.now()): Promise<BackupResult> {
  const [boards, scenes, folders, tags, thumbnails, libraryItems] = await Promise.all([
    db.boards.toArray(),
    db.scenes.toArray(),
    db.folders.toArray(),
    db.tags.toArray(),
    db.thumbnails.toArray(),
    loadLibraryItems(),
  ]);
  const scenesById = new Map(scenes.map((scene) => [scene.boardId, scene]));
  const thumbsById = new Map(thumbnails.map((thumb) => [thumb.boardId, thumb]));
  const entries: Zippable = {};
  const manifestBoards: BoardEntry[] = [];

  for (const board of boards) {
    const scene = scenesById.get(board.id);
    if (!scene) continue;
    const files = await toBinaryFiles(await getFileRecords(scene.fileIds));
    const file = `boards/${safeFileName(board.title)}--${board.id}.excalidraw`;
    entries[file] = strToU8(serializeExcalidrawFile({ elements: scene.elements, appState: scene.appState, files }));

    const entry: BoardEntry = { ...board, file };
    delete (entry as Partial<Board>).searchText;
    const thumb = thumbsById.get(board.id);
    if (thumb) {
      entry.thumbnail = `thumbnails/${board.id}.png`;
      // PNG is already compressed.
      entries[entry.thumbnail] = [new Uint8Array(thumb.data), { level: 0 }];
    }
    manifestBoards.push(entry);
  }

  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: now,
    origin: APP_ORIGIN,
    boards: manifestBoards,
    folders,
    tags,
  };
  if (libraryItems.length) {
    manifest.library = LIBRARY;
    entries[LIBRARY] = strToU8(
      JSON.stringify({ type: "excalidrawlib", version: 2, source: APP_ORIGIN, libraryItems }),
    );
  }
  entries[MANIFEST] = strToU8(JSON.stringify(manifest, null, 2));

  const zipped = zipSync(entries, { level: 6 });
  const stamp = new Date(now).toISOString().slice(0, 10);
  return {
    blob: new Blob([zipped], { type: "application/zip" }),
    fileName: `trazo-backup-${stamp}.zip`,
    boardCount: manifestBoards.length,
  };
}

/** Call after the backup file was handed to the user. */
export async function markBackupDone(at = Date.now()): Promise<void> {
  await setLastBackupAt(at);
}

export interface RestoreResult {
  added: number;
  updated: number;
  skipped: number;
}

/**
 * Merges a backup into this device: by board id, the newer `updatedAt` wins
 * (so restoring an old backup never overwrites newer work). Folders, tags and
 * library items are added when missing.
 */
export async function restoreBackup(blob: Blob): Promise<RestoreResult> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  } catch {
    throw new Error("El archivo no es un .zip válido.");
  }
  const manifestBytes = entries[MANIFEST];
  if (!manifestBytes) throw new Error("Este .zip no es un backup de Trazo (falta trazo.json).");
  const manifest = JSON.parse(strFromU8(manifestBytes)) as BackupManifest;
  if (manifest.format !== BACKUP_FORMAT || manifest.version !== 1) {
    throw new Error("Formato de backup no compatible.");
  }

  const result: RestoreResult = { added: 0, updated: 0, skipped: 0 };

  for (const entry of manifest.boards) {
    const existing = await db.boards.get(entry.id);
    if (existing && existing.updatedAt >= entry.updatedAt) {
      result.skipped += 1;
      continue;
    }
    const fileBytes = entries[entry.file];
    if (!fileBytes) {
      result.skipped += 1;
      continue;
    }
    const data = parseExcalidrawFile(strFromU8(fileBytes));
    const fileIds = collectFileIds(data.elements);
    const fileRecords: FileRecord[] = await toFileRecords(binaryFilesMap(data.files), fileIds);
    const thumbBytes = entry.thumbnail ? entries[entry.thumbnail] : undefined;
    const { file: _file, thumbnail: _thumbnail, ...meta } = entry;
    void _file;
    void _thumbnail;
    const board: Board = {
      ...meta,
      thumbnailHash: thumbBytes ? meta.sceneHash : null,
      searchText: buildSearchText(entry.title, data.elements),
    };

    await db.transaction("rw", [db.boards, db.scenes, db.files, db.thumbnails], async () => {
      await db.boards.put(board);
      await db.scenes.put({ boardId: board.id, elements: data.elements, appState: data.appState, viewport: null, fileIds });
      const stored = await db.files.where("id").anyOf(fileIds).primaryKeys();
      await db.files.bulkPut(fileRecords.filter((file) => !stored.includes(file.id)));
      if (thumbBytes) {
        await db.thumbnails.put({
          boardId: board.id,
          data: new Uint8Array(thumbBytes).buffer,
          mimeType: "image/png",
          background: data.appState.viewBackgroundColor ?? "#ffffff",
          sceneHash: board.sceneHash,
          updatedAt: Date.now(),
        });
      } else {
        await db.thumbnails.delete(board.id);
      }
    });
    if (existing) result.updated += 1;
    else result.added += 1;
  }

  await db.transaction("rw", db.folders, db.tags, async () => {
    const [folderIds, tagIds] = await Promise.all([
      db.folders.toCollection().primaryKeys(),
      db.tags.toCollection().primaryKeys(),
    ]);
    await db.folders.bulkAdd(manifest.folders.filter((folder) => !folderIds.includes(folder.id)));
    await db.tags.bulkAdd(manifest.tags.filter((tag) => !tagIds.includes(tag.id)));
  });

  if (manifest.library && entries[manifest.library]) {
    const library = JSON.parse(strFromU8(entries[manifest.library])) as { libraryItems?: LibraryItems };
    const current = await loadLibraryItems();
    const known = new Set(current.map((item) => item.id));
    const incoming = (library.libraryItems ?? []).filter((item) => !known.has(item.id));
    if (incoming.length) await saveLibraryItems([...current, ...incoming]);
  }

  return result;
}

/** True when boards changed since the last backup and it's been a while. */
export function needsBackupReminder(boards: readonly Board[], lastBackupAt: number | null, now = Date.now()): boolean {
  const live = boards.filter((board) => board.deletedAt === null);
  if (live.length === 0) return false;
  const reference = lastBackupAt ?? Math.min(...live.map((board) => board.createdAt));
  const changedSince = live.some((board) => board.updatedAt > (lastBackupAt ?? 0));
  return changedSince && now - reference > days(BACKUP_REMINDER_DAYS);
}
