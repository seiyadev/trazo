import { strToU8, zipSync, type Zippable } from "fflate";

export const BACKUP_FORMAT = "trazo-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_MANIFEST = "trazo.json";
export const BACKUP_LIBRARY = "library.excalidrawlib";
/** Nivel de zlib: los `.excalidraw` son JSON muy repetitivo. */
const ZIP_LEVEL = 6;
const MAX_FILE_NAME = 80;

/** Metadatos de un tablero en el manifiesto (los campos del tablero local, sin la búsqueda). */
export interface BackupBoardEntry {
  id: string;
  title: string;
  folderId: string | null;
  tagIds: string[];
  favoritedAt: number | null;
  createdAt: number;
  updatedAt: number;
  openedAt: number;
  deletedAt: number | null;
  sceneHash: number;
  thumbnailHash: number | null;
  freedrawCount: number;
  /** Desde 0.4.0: relojes del sync. Los respaldos anteriores no los traen. */
  clocks?: Record<string, string>;
  file: string;
  thumbnail?: string;
}

export interface BackupManifest<Folder = unknown, Tag = unknown> {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: number;
  origin: string;
  boards: BackupBoardEntry[];
  folders: Folder[];
  tags: Tag[];
  library?: string;
}

/** Nombre de archivo seguro en cualquier sistema (sin reservados ni controles), legible. */
export function safeFileName(title: string, fallback = "board"): string {
  const cleaned = title
    .normalize("NFC")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FILE_NAME);
  return cleaned || fallback;
}

export const boardFilePath = (title: string, id: string) => `boards/${safeFileName(title)}--${id}.excalidraw`;
export const thumbnailPath = (id: string) => `thumbnails/${id}.png`;
export const backupFileName = (at: number) => `trazo-backup-${new Date(at).toISOString().slice(0, 10)}.zip`;

export interface BackupBoardInput {
  entry: Omit<BackupBoardEntry, "file" | "thumbnail">;
  /** `.excalidraw` ya serializado. */
  sceneJson: string;
  thumbnail?: Uint8Array;
}

export interface BackupInput<Folder, Tag> {
  exportedAt: number;
  origin: string;
  boards: readonly BackupBoardInput[];
  folders: Folder[];
  tags: Tag[];
  libraryItems: readonly unknown[];
}

/** Arma el zip del respaldo: un `.excalidraw` por tablero, miniaturas, biblioteca y manifiesto. */
export function buildBackupArchive<Folder, Tag>(input: BackupInput<Folder, Tag>): { zip: Uint8Array; boardCount: number } {
  const entries: Zippable = {};
  const boards: BackupBoardEntry[] = [];
  for (const board of input.boards) {
    const entry: BackupBoardEntry = { ...board.entry, file: boardFilePath(board.entry.title, board.entry.id) };
    entries[entry.file] = strToU8(board.sceneJson);
    if (board.thumbnail) {
      entry.thumbnail = thumbnailPath(board.entry.id);
      // El PNG ya está comprimido.
      entries[entry.thumbnail] = [board.thumbnail, { level: 0 }];
    }
    boards.push(entry);
  }
  const manifest: BackupManifest<Folder, Tag> = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: input.exportedAt,
    origin: input.origin,
    boards,
    folders: input.folders,
    tags: input.tags,
  };
  if (input.libraryItems.length) {
    manifest.library = BACKUP_LIBRARY;
    entries[BACKUP_LIBRARY] = strToU8(
      JSON.stringify({ type: "excalidrawlib", version: 2, source: input.origin, libraryItems: input.libraryItems }),
    );
  }
  entries[BACKUP_MANIFEST] = strToU8(JSON.stringify(manifest, null, 2));
  return { zip: zipSync(entries, { level: ZIP_LEVEL }), boardCount: boards.length };
}
