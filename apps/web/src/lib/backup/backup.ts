import { BOARD_FIELDS, FOLDER_FIELDS, mergeBoards, TAG_FIELDS } from "@trazo/shared";
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

import { safeFileName } from "@/lib/blob";
import { APP_ORIGIN, BACKUP_REMINDER_DAYS, days } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import { getFileRecords } from "@/lib/db/files";
import { loadLibraryItems, saveLibraryItems, setLastBackupAt } from "@/lib/db/meta";
import { db } from "@/lib/db/schema";
import { mergeElementsIntoScene, sceneTables } from "@/lib/db/scenes";
import type { Board, BoardClocks, FileRecord, Folder, FolderClocks, PersistedAppState, Tag, TagClocks } from "@/lib/db/types";
import { parseExcalidrawFile, serializeExcalidrawFile } from "@/lib/backup/excalidraw-file";
import { toBinaryFiles, toFileRecords, binaryFilesMap } from "@/lib/excalidraw/scene-utils";
import type { LibraryItems } from "@/lib/excalidraw/types";
import { buildSearchText, collectFileIds } from "@/lib/search";
import { legacyClocks } from "@/lib/sync/legacy-clocks";
import { enqueue, syncTables } from "@/lib/sync/local-writes";
import { boardToSync, syncedBoardFields } from "@/lib/sync/records";

export const BACKUP_FORMAT = "trazo-backup";
const MANIFEST = "trazo.json";
const LIBRARY = "library.excalidrawlib";

/** Los relojes son opcionales: los respaldos anteriores al sync (0.3.0 y antes) no los tienen. */
type BoardEntry = Omit<Board, "searchText" | "clocks"> & { clocks?: BoardClocks; file: string; thumbnail?: string };

interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: number;
  origin: string;
  boards: BoardEntry[];
  folders: (Omit<Folder, "clocks"> & { clocks?: FolderClocks })[];
  tags: (Omit<Tag, "clocks"> & { clocks?: TagClocks })[];
  library?: string;
}

export interface BackupResult {
  blob: Blob;
  fileName: string;
  boardCount: number;
}

/**
 * Backup completo: un `.excalidraw` independiente por tablero (con imágenes
 * incrustadas, así cada uno abre también en excalidraw.com), miniaturas, la
 * biblioteca de formas y un manifiesto con carpetas, etiquetas y metadatos de
 * tableros. También es la forma de mover tableros entre dispositivos
 * (Mac ↔ iPad) mientras no haya sincronización.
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
      // El PNG ya está comprimido.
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

/** Llamar después de entregar el archivo de backup al usuario. */
export async function markBackupDone(at = Date.now()): Promise<void> {
  await setLastBackupAt(at);
}

export interface RestoreResult {
  added: number;
  updated: number;
  skipped: number;
}

/**
 * Combina un backup en este dispositivo: por id de tablero, gana el `updatedAt`
 * más reciente (así restaurar un backup antiguo nunca sobrescribe trabajo más
 * nuevo). Las carpetas, etiquetas y elementos de la biblioteca se agregan si faltan.
 */
export async function restoreBackup(blob: Blob): Promise<RestoreResult> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  } catch (cause) {
    throw new AppError("backup/invalid-zip", { cause });
  }
  const manifestBytes = entries[MANIFEST];
  if (!manifestBytes) throw new AppError("backup/not-trazo");
  const manifest = JSON.parse(strFromU8(manifestBytes)) as BackupManifest;
  if (manifest.format !== BACKUP_FORMAT || manifest.version !== 1) {
    throw new AppError("backup/unsupported");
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
      // Respaldos anteriores al sync no traen relojes: valen lo que su fecha (pierden ante ediciones más nuevas).
      clocks: meta.clocks ?? legacyClocks(BOARD_FIELDS, meta.updatedAt),
      thumbnailHash: thumbBytes ? meta.sceneHash : null,
      searchText: buildSearchText(entry.title, data.elements),
    };

    await db.transaction("rw", [...sceneTables(), db.files, db.thumbnails], async () => {
      if (existing) {
        // Los elementos pasan por el merge: restaurar con sync activo no puede bajar versiones.
        const scene = await db.scenes.get(board.id);
        const merged = mergeBoards(boardToSync(existing, scene?.appState ?? {}), boardToSync(board, data.appState));
        await db.boards.update(board.id, syncedBoardFields(merged));
        await db.scenes.update(board.id, { appState: merged.appState as PersistedAppState });
        await enqueue("board", board.id);
        await mergeElementsIntoScene({ ...existing, ...syncedBoardFields(merged) }, data.elements);
      } else {
        await db.boards.put(board);
        await db.scenes.put({ boardId: board.id, elements: data.elements, appState: data.appState, viewport: null, fileIds });
        await enqueue("board", board.id);
        if (data.elements.length) await enqueue("scene", board.id);
      }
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

  await db.transaction("rw", [db.folders, db.tags, ...syncTables()], async () => {
    const [folderIds, tagIds] = await Promise.all([
      db.folders.toCollection().primaryKeys(),
      db.tags.toCollection().primaryKeys(),
    ]);
    const folders = manifest.folders
      .filter((folder) => !folderIds.includes(folder.id))
      .map((folder) => ({ ...folder, clocks: folder.clocks ?? legacyClocks(FOLDER_FIELDS, folder.createdAt) }));
    const tags = manifest.tags
      .filter((tag) => !tagIds.includes(tag.id))
      .map((tag) => ({ ...tag, clocks: tag.clocks ?? legacyClocks(TAG_FIELDS, tag.createdAt) }));
    await db.folders.bulkAdd(folders);
    await db.tags.bulkAdd(tags);
    for (const folder of folders) await enqueue("folder", folder.id);
    for (const tag of tags) await enqueue("tag", tag.id);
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

/** Verdadero cuando hay tableros modificados desde el último backup y ya pasó un tiempo. */
export function needsBackupReminder(boards: readonly Board[], lastBackupAt: number | null, now = Date.now()): boolean {
  const live = boards.filter((board) => board.deletedAt === null);
  if (live.length === 0) return false;
  const reference = lastBackupAt ?? Math.min(...live.map((board) => board.createdAt));
  const changedSince = live.some((board) => board.updatedAt > (lastBackupAt ?? 0));
  return changedSince && now - reference > days(BACKUP_REMINDER_DAYS);
}
